const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync('Estimate_Desk.html', 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(script);
assert.ok(!html.includes('ai-review.js'));
assert.ok(!html.includes('aiPanel'));
assert.ok(!/\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(/.test(script));
const core = script.slice(0, script.indexOf('const $='));
const context = vm.createContext({assert, console});
vm.runInContext(core + '\nlet model=blank();', context);
vm.runInContext(`
for (const text of ['No project has started yet', 'no any project started',
  'no work has started', 'project has not started', 'Work has not begun',
  'projects have not yet started', 'Not started', 'no project started']) {
  assert.equal(extract(text).flags.phase, 'y', text);
}
for (const text of ['The project has started', 'Work is in progress',
  'No project has started, but the contractor already started',
  'No work has started on the roof. Kitchen work has started.']) {
  assert.equal(extract(text).flags.phase, 'n', text);
}
assert.equal(extract('No project requested').flags.phase, undefined);
model=blank();model.note='No project has started yet';readNote(model);
assert.equal(review(model).decision,'Needs information');
assert.equal(review(model).pct,0);

model=blank();model.note='WA, kitchen remodel, 100 sq ft. No project has started yet';readNote(model);
model.miles='20';model.projects[0].confirmed=true;
for(const [key] of qaChecks)model.flags[key]='y';
assert.equal(review(model).pct,30,'Suggested answers must not earn points');
assert.equal(review(model).decision,'Needs information');
for(const [key] of qaChecks)model.overrides[key]=true;
assert.equal(review(model).pct,100);
assert.equal(review(model).decision,'Ready to send');
model.flags.owner='';delete model.overrides.owner;
assert.equal(review(model).decision,'Needs information');
model.flags.owner='y';
assert.equal(review(model).pct,90);
assert.equal(review(model).decision,'Needs information');
model.overrides.owner=true;
model.note+='; actually work already started';readNote(model);
model.projects[0].confirmed=true;
assert.equal(review(model).decision,'Do not send','Notes cannot contradict a confirmed Yes');

for(const miles of ['41','44','80','121','-1']){
 model=blank();model.note='WA kitchen remodel 100 sq ft';readNote(model);
 model.miles=miles;model.projects[0].confirmed=true;
 for(const [key] of qaChecks){model.flags[key]='y';model.overrides[key]=true;}
 assert.notEqual(review(model).decision,'Ready to send','Unresolved mileage: '+miles);
}
for(const note of ['Wrong number', 'Do not call', 'stop calling']){
 model=blank();model.note=note;readNote(model);
 assert.equal(review(model).decision,'Do not send',note);
}
assert.equal(extract('not a wrong number').blocks.length,0);
assert.equal(extract('not a wrong number').flags.contact,undefined);
assert.equal(extract('not a wrong number, but stop calling').blocks.length,1);
for(const note of ['WA roof 1000-1500 sq ft','WA roof -500 sq ft',
 'WA roof 1000–1500 sq ft within 30-45 days','WA roof -10 x 20 ft']){
 assert.equal(extract(note).qty,'',note);
}
assert.equal(extract('WA roof 10 x 20 ft').qty,'200');
assert.equal(extract('WA roof 1500 sq ft within 30-45 days').qty,'1500');
assert.equal(extract('Owner confirmed, WA, 56 miles. Wants to replace 150 linear feet of wood fencing.').qty,'150');
console.log('Passed: qualification rules, confirmed scoring, contradictions, stop requests, measurements and syntax.');
`, context);

// Execute startup and render real UI functions using minimal DOM stand-ins.
const elements = new Map();
function element(id) {
  if (!elements.has(id)) elements.set(id, {
    value:'', innerHTML:'', textContent:'', hidden:false, open:false, dataset:{},
    addEventListener(){},focus(){},setAttribute(){},removeAttribute(){},
    classList:{toggle(){}},
  });
  return elements.get(id);
}
const events = {};
const ui = vm.createContext({
  assert, console, setTimeout, clearTimeout,
  document:{getElementById:element,querySelectorAll:()=>[],addEventListener:(type,fn)=>{events[type]=fn}},
  window:{scrollTo(){}},localStorage:{getItem:()=>null},
});
vm.runInContext(script,ui);
vm.runInContext(`
reset();model.note='Owner confirmed, WA, 56 miles. Wants to replace 150 linear feet of wood fencing. No project has started yet';
$('notes').value=model.note;readNote(model);render();
assert.ok($('checks').innerHTML.includes('Suggested · confirm'));
assert.ok($('checks').innerHTML.includes('positive sign from the notes'));
assert.ok($('score').innerHTML.includes('Needs information'));
assert.ok(!crm().includes('AI note review'));
model.flags.phase='y';model.overrides.phase=true;checks();
assert.ok($('checks').innerHTML.includes('confirmed positive qualification'));
model.note='Stop calling';readNote(model);render();
assert.ok($('score').innerHTML.includes('Do not send'));
assert.ok($('coach').innerHTML.includes('Stop contact'));
console.log('Passed: startup, suggestion badges, confirmed phase, status rendering and CRM summary.');
`,ui);

// Follow the actual button handler: correcting work status must clear its hold.
vm.runInContext('reset(0);',ui);
function selectPhase(value){
  events.click({target:{closest:()=>({dataset:{act:'flag:phase:'+value}})}});
}
selectPhase('n');
vm.runInContext("assert.equal(gd().decision,'Do not send');",ui);
selectPhase('y');
vm.runInContext(`
assert.equal(model.flags.phase,'y');
assert.equal(model.overrides.phase,true);
assert.equal(gd().decision,'Needs information');
assert.ok(!gd().blocks.some(reason=>reason.includes('Work underway')));
assert.ok($('checks').innerHTML.includes('>Not started</button>'));
assert.ok($('checks').innerHTML.includes('>Already started</button>'));
assert.ok(!$('checks').innerHTML.includes('Has any work actually started yet?'));
model.projects[0].confirmed=true;
for(const [key] of qaChecks){model.flags[key]='y';model.overrides[key]=true;}
assert.equal(gd().decision,'Ready to send');
`,ui);
selectPhase('n');
vm.runInContext("assert.equal(gd().decision,'Do not send');",ui);
selectPhase('y');
vm.runInContext("assert.equal(gd().decision,'Ready to send');",ui);
console.log('Passed: Not started clears the work-status hold; Already started blocks sending.');
