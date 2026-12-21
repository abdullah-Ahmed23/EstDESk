# Deploy Estimate Desk to Vercel

This version uses notes plus a confirmed checklist. There is no AI API, Python server, database or environment-variable setup. No call notes are uploaded by the app.

## Git deployment

1. Put this project in a GitHub repository.
2. In Vercel, select **Add New → Project** and import that repository.
3. Use these settings (also saved in `vercel.json`):

   | Setting | Value |
   | --- | --- |
   | Framework preset | Other |
   | Root directory | Folder containing `package.json` |
   | Build command | `npm run build` |
   | Output directory | `public` |
   | Environment variables | None |

4. Click **Deploy**, then open the generated site URL.

Only the generated static app files under `public/` are published: `index.html`, `lead-app.js`, and the offline `zip-locations.js` directory. The source catalog, tests and builder prompt are not published. Vercel's [build configuration documentation](https://vercel.com/docs/builds/configure-a-build) explains these settings.

## Deploy from this folder instead

With Node.js installed, open a terminal here and run:

```powershell
npm.cmd test
npm.cmd run build
npx.cmd vercel --prod
```

These Windows commands avoid PowerShell's restriction on `.ps1` launchers. On macOS or Linux, use `npm` and `npx` without `.cmd`.

The Vercel CLI may ask you to sign in and select a project. Keep the settings above when prompted. See the [Vercel deployment documentation](https://vercel.com/docs/deployments).

## Check the deployed site

- Start a new lead. Enter: `Owner confirmed, WA, 56 miles. Wants to replace 150 linear feet of wood fencing. No project has started yet.`
- Confirm that work not started is shown as a positive suggestion and that the lead still needs information.
- Verify project scope and pricing, then explicitly confirm every required qualification answer. The status becomes Ready to send only when all requirements pass.
- Confirm that the five-stage progress bar advances, the Ask next card navigates to the relevant field, appointment controls remain locked before qualification, and Submit to QA is disabled until Ready to send.
- Enter a stop-contact request and check that the status becomes Do not send.
- Search for `Portl`, `981`, and `Van Nuys` and confirm that the offline suggestion list appears. Select `97205`, `98101`, and `91401` and confirm that Portland, Seattle, and Van Nuys are selected respectively. ZIP mileage is approximate and must remain pending until manually verified.
- Confirm that saved leads reopen after a refresh and that backups export successfully. Lead notes and aggregate QA counts remain browser-specific.

This prepares a static deployment; it does not create team logins or shared CRM storage. AI fees are eliminated; Vercel hosting is subject to your chosen plan.
