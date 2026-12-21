const fs = require('node:fs');
const path = require('node:path');
const output = path.join(__dirname, 'public');
fs.mkdirSync(output, {recursive:true});
// Publish only the self-contained site, never workspace files or call data.
const html = fs.readFileSync(path.join(__dirname, 'Estimate_Desk.html'));
fs.writeFileSync(path.join(output, 'index.html'), html);
fs.copyFileSync(path.join(__dirname, 'lead-app.js'),path.join(output,'lead-app.js'));
fs.copyFileSync(path.join(__dirname, 'zip-locations.js'),path.join(output,'zip-locations.js'));
console.log('Built public/index.html. No AI service or API key required.');
