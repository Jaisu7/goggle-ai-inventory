// Fastrack Inventory: training deck with screenshots and embedded videos.
const pptxgen = require('pptxgenjs');
const sharp = require('sharp');
const fs = require('fs');
const React = require('react');
const RDS = require('react-dom/server');
const lu = require('react-icons/lu');
const { applyTheme } = require('/root/.claude/skills/synced/8d135775-3b85-45d9-a6f6-be2ed68c7f00_e9d9c387-fd10-467a-9355-f221d23a4cda/pptx/scripts/apply_theme.js');

const THEME = {
  name: 'Fastrack', headFontFace: 'Calibri', bodyFontFace: 'Calibri',
  colors: { dk1: '17211D', lt1: 'FFFFFF', dk2: '14231D', lt2: 'F5F7F6', accent1: '007A46', accent2: '008B50', accent3: '2F6FAE',
    accent4: 'C27A12', accent5: 'B42318', accent6: '7B8781', hlink: '007A46', folHlink: '2F6FAE' },
};
const HEX = { ink: '17211D', muted: '5F6B64', line: 'E4EAE6', side: '14231D', green: '007A46', soft: 'EAF5EF', warn: '8F5200', warnBg: 'FFF6E6', bg: 'F5F7F6' };
const IMG = __dirname + '/img/';

async function icon(name, color = '007A46', size = 256) {
  const svg = RDS.renderToStaticMarkup(React.createElement(lu[name], { color: '#' + color, size }));
  return 'image/png;base64,' + (await sharp(Buffer.from(svg)).png().toBuffer()).toString('base64');
}
const b64 = (p, mime) => mime + ';base64,' + fs.readFileSync(p).toString('base64');
async function dims(p) { const m = await sharp(p).metadata(); return { w: m.width, h: m.height }; }

(async () => {
  const pres = new pptxgen();
  pres.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5 in
  pres.title = 'Fastrack Inventory: user training'; pres.author = 'Fastrack Metallic'; pres.company = 'Fastrack Metallic';
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  const C = pres.SchemeColor;
  const logoPng = 'image/png;base64,' + (await sharp(fs.readFileSync(__dirname + '/fasttrack_logo.svg')).resize(512).png().toBuffer()).toString('base64');

  pres.defineSlideMaster({ title: 'Title', background: { color: HEX.side }, objects: [
    { image: { data: logoPng, x: 0.8, y: 0.8, w: 1.3, h: 1.1 } },
    { placeholder: { options: { name: 'title', type: 'title', x: 0.8, y: 2.9, w: 11.5, h: 1.6, fontSize: 48, bold: true, color: C.background1, valign: 'bottom', align: 'left', margin: 0 }, text: '' } },
    { placeholder: { options: { name: 'body', type: 'body', x: 0.8, y: 4.65, w: 10.5, h: 1.2, fontSize: 20, color: 'A9C2B5', valign: 'top', align: 'left', margin: 0 }, text: '' } },
  ] });
  pres.defineSlideMaster({ title: 'Section', background: { color: HEX.side }, objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: 0.8, y: 2.7, w: 11.5, h: 1.3, fontSize: 44, bold: true, color: C.background1, valign: 'bottom', align: 'left', margin: 0 }, text: '' } },
    { placeholder: { options: { name: 'body', type: 'body', x: 0.8, y: 4.15, w: 11, h: 1.0, fontSize: 20, color: 'A9C2B5', valign: 'top', align: 'left', margin: 0 }, text: '' } },
  ] });
  pres.defineSlideMaster({ title: 'Content', background: { color: 'FFFFFF' }, margin: [0.5, 0.6, 0.6, 0.6], objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 0.35, w: 11.4, h: 0.8, fontSize: 32, bold: true, color: C.text1, valign: 'middle', align: 'left', margin: 0 }, text: '' } },
    { image: { data: logoPng, x: 12.25, y: 0.42, w: 0.6, h: 0.51 } },
    { text: { text: 'Fastrack Inventory · user training', options: { x: 0.6, y: 7.0, w: 6, h: 0.3, fontSize: 10, color: '66716A', margin: 0 } } },
  ], slideNumber: { x: 12.2, y: 7.0, w: 0.6, h: 0.3, fontSize: 10, color: '66716A', align: 'right' } });

  // ---- helpers ----
  async function shot(slide, file, box, opts = {}) {
    const p = IMG + file + '.jpg', d = await dims(p), r = Math.min(box.w / d.w, box.h / d.h);
    const w = d.w * r, h = d.h * r, x = box.x + (opts.align === 'center' ? (box.w - w) / 2 : 0), y = box.y + (opts.valign === 'middle' ? (box.h - h) / 2 : 0);
    slide.addImage({ path: p, x, y, w, h, altText: opts.alt || file, objectName: 'shot ' + file });
    slide.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { type: 'none' }, line: { color: HEX.line, width: 1 }, objectName: 'frame ' + file });
    if (opts.caption) slide.addText(opts.caption, { x, y: y + h + 0.06, w: opts.capW || Math.max(w, 3), h: opts.capH || 0.3, valign: 'top', fontSize: 11, color: '66716A', margin: 0, isTextBox: true });
    return { x, y, w, h };
  }
  async function video(slide, file, box, caption) {
    const pd = await dims(IMG + 'poster-' + file + '.jpg'), r = Math.min(box.w / pd.w, box.h / pd.h), w = pd.w * r, h = pd.h * r;
    const x = box.x + (box.w - w) / 2, y = box.y;
    slide.addMedia({ type: 'video', path: __dirname + '/' + file + '.mp4', x, y, w, h, cover: b64(IMG + 'poster-' + file + '.jpg', 'image/jpeg'), objectName: 'video ' + file });
    slide.addText([{ text: '▶ Video: ', options: { bold: true, color: HEX.green } }, { text: caption + '. Plays in PowerPoint; a printout shows this frame.' }],
      { x, y: y + h + 0.08, w, h: 0.35, fontSize: 12, color: HEX.muted, margin: 0, isTextBox: true });
  }
  function steps(slide, items, box, size = 15) {
    slide.addText(items.map((t, i) => ({ text: t, options: { bullet: { type: 'number' }, breakLine: i < items.length - 1, paraSpaceAfter: 8 } })),
      { x: box.x, y: box.y, w: box.w, h: box.h, fontSize: size, color: C.text1, valign: 'top', margin: 0, isTextBox: true });
  }
  function bullets(slide, items, box, size = 15) {
    slide.addText(items.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < items.length - 1, paraSpaceAfter: 7 } })),
      { x: box.x, y: box.y, w: box.w, h: box.h, fontSize: size, color: C.text1, valign: 'top', margin: 0, isTextBox: true });
  }
  async function card(slide, x, y, w, h, ic, title, body, tone = 'soft') {
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.12, fill: { color: tone === 'warn' ? HEX.warnBg : HEX.bg }, line: { color: tone === 'warn' ? 'F1D3A0' : HEX.line, width: 1 }, objectName: 'card ' + title });
    slide.addShape(pres.shapes.OVAL, { x: x + 0.25, y: y + 0.25, w: 0.62, h: 0.62, fill: { color: tone === 'warn' ? 'FBE3B8' : 'D9EFE2' }, line: { type: 'none' } });
    slide.addImage({ data: await icon(ic, tone === 'warn' ? '8F5200' : '007A46'), x: x + 0.39, y: y + 0.39, w: 0.34, h: 0.34 });
    slide.addText(title, { x: x + 1.05, y: y + 0.22, w: w - 1.25, h: 0.45, fontSize: 17, bold: true, color: C.text1, margin: 0, valign: 'middle', isTextBox: true });
    slide.addText(body, { x: x + 1.05, y: y + 0.7, w: w - 1.25, h: h - 0.85, fontSize: 13.5, color: HEX.muted, margin: 0, valign: 'top', isTextBox: true });
  }
  const content = (title, section) => { const s = pres.addSlide({ masterName: 'Content', sectionTitle: section }); s.addText(title, { placeholder: 'title' }); return s; };
  const divider = (title, sub, section) => { pres.addSection({ title: section }); const s = pres.addSlide({ masterName: 'Section', sectionTitle: section }); s.addText(title, { placeholder: 'title' }); s.addText(sub, { placeholder: 'body' }); return s; };

  // ---- 1 Title ----
  pres.addSection({ title: 'Introduction' });
  let s = pres.addSlide({ masterName: 'Title', sectionTitle: 'Introduction' });
  s.addText('Fastrack Inventory', { placeholder: 'title' });
  s.addText('Sheet stock, leftovers and laser jobs for Fastrack Metallic and PROMED. User training, 7 December 2026.', { placeholder: 'body' });
  s.addNotes('Welcome. This deck shows every part of the new sheet inventory system: who uses what, and how. The videos play inside PowerPoint.');

  // ---- 2 What it does ----
  s = content('One place for both companies’ sheet metal', 'Introduction');
  await card(s, 0.6, 1.45, 3.9, 2.4, 'LuLayers', 'Full sheets', 'Every sheet on racks A, B and C, per company and shelf. Stock changes only through deliveries, cuts, loans and counts, so every change has a record.');
  await card(s, 4.72, 1.45, 3.9, 2.4, 'LuScissors', 'Leftovers', 'Each reusable piece gets a name from its material and thickness (FT-SS1-4, FT-MS3-2…), written on it with a marker, and a section L1–L5. The system finds the smallest piece that fits a part.');
  await card(s, 8.84, 1.45, 3.9, 2.4, 'LuCrosshair', 'The laser', 'One queue for both companies. The operator sees only CUT THIS FIRST and confirms each sheet with Cut done.');
  await card(s, 0.6, 4.1, 6.0, 2.4, 'LuArrowLeftRight', 'Between the companies', 'Sheets Fastrack and PROMED lend each other are recorded as loans and kept as a balance until paid back.');
  await card(s, 6.74, 4.1, 6.0, 2.4, 'LuShieldCheck', 'Safe by design', 'Runs on the factory network only. Stock can never go below zero. Pressing a button twice records it once. Every action is logged with a name.');
  s.addNotes('Four jobs in one system: full sheets, leftovers, the laser queue, and loans between the two companies.');

  // ---- 3 The day ----
  s = content('The working day in five steps', 'Introduction');
  const flow = [['LuClipboardList', 'Job comes in', 'Aneesh, Jithin or Jaise check whether a full sheet or a leftover can do it.'],
    ['LuPackagePlus', 'Add the job', 'Program number from Lantek, job name, thickness, size, sheets, dispatch date, priority.'],
    ['LuListOrdered', 'The queue', 'Decides what is cut first. Only the office changes the order.'],
    ['LuCrosshair', 'Cut', 'The operator takes the sheet, cuts it, clicks Cut done. One sheet leaves stock.'],
    ['LuCircleCheck', 'Done', 'When the last sheet of a job is cut, the designer and the office are told.']];
  for (let i = 0; i < 5; i++) {
    const x = 0.6 + i * 2.46;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.6, w: 2.24, h: 4.3, rectRadius: 0.12, fill: { color: i === 3 ? 'E3F3EA' : HEX.bg }, line: { color: HEX.line, width: 1 } });
    s.addText(String(i + 1), { x: x + 0.25, y: 1.85, w: 0.6, h: 0.6, fontSize: 30, bold: true, color: HEX.green, margin: 0, isTextBox: true });
    s.addImage({ data: await icon(flow[i][0]), x: x + 1.5, y: 1.95, w: 0.45, h: 0.45 });
    s.addText(flow[i][1], { x: x + 0.25, y: 2.65, w: 1.85, h: 0.5, fontSize: 18, bold: true, color: C.text1, margin: 0, isTextBox: true });
    s.addText(flow[i][2], { x: x + 0.25, y: 3.2, w: 1.85, h: 2.5, fontSize: 14, color: HEX.muted, margin: 0, valign: 'top', isTextBox: true });
  }
  s.addNotes('This is the flow the system follows. Step 4 is the only step at the laser PC.');

  // ---- 4 People ----
  s = content('Who uses it, and how they sign in', 'Introduction');
  const people = [['Office', 'Jaise (admin), Jithin (manager), Aneesh (programmer)', 'jaise@admin · jithin@manager · aneesh@programmer'],
    ['Store', 'Franklin', 'franklin@store'], ['Laser operators', 'Rahul, Siva, Jishan, Satya (laser PC only)', 'rahul@operator · siva@operator · jishan@operator · satya@operator'],
    ['Designers', 'Amal, Biju, Arun, Kiran', 'amal@designer · biju@designer · arun@designer · kiran@designer'],
    ['Owners', 'Prasad, Naveen (read only)', 'prasad@owner · naveen@owner'], ['Accounts', 'Stemil (read only)', 'stemil@accountant']];
  const rows = [[{ text: 'Group', options: { bold: true } }, { text: 'People', options: { bold: true } }, { text: 'Sign in as', options: { bold: true } }],
    ...people.map(p => [{ text: p[0], options: { bold: true } }, p[1], { text: p[2], options: { color: HEX.green, bold: true } }])];
  s.addTable(rows, { x: 0.6, y: 1.45, w: 8.1, colW: [1.6, 3.0, 3.5], fontSize: 13, color: C.text1, border: { type: 'solid', color: HEX.line, pt: 1 }, rowH: 0.62, valign: 'middle', fill: { color: 'FFFFFF' } });
  await shot(s, '01-signin', { x: 9.0, y: 1.45, w: 3.75, h: 3.2 }, { caption: 'The sign-in screen' });
  s.addText([{ text: 'name@role. ', options: { bold: true, color: HEX.green } }, { text: 'Typing only the name also works when nobody else has it. First sign-in: change the temporary password to your own, 12+ characters.' }],
    { x: 9.0, y: 5.0, w: 3.75, h: 1.6, fontSize: 13.5, color: C.text1, margin: 0, valign: 'top', isTextBox: true });
  s.addNotes('Everyone has their own sign-in. The Users page fills the name in as name@role when the Admin adds someone.');

  // ---- 5 Finding your way ----
  s = content('Finding your way around', 'Introduction');
  await shot(s, '02-dashboard-top', { x: 0.6, y: 1.4, w: 7.6, h: 5.3 });
  bullets(s, ['Side menu: pages grouped by work. You only see what your job uses.', 'Fastrack logo: back to your home screen from anywhere.', 'Collapse menu: icons only; point at one for its name.',
    'Search (Ctrl + K): jobs, FT leftovers, materials, racks, pages.', 'Bell: your notices; switch on alerts in the background.', 'Your name: change password, Switch employee.'], { x: 8.55, y: 1.5, w: 4.2, h: 5.2 }, 14.5);
  s.addNotes('The frame is the same on every page: menu on the left, top bar with search, notices and your name.');

  // ---- Dashboards ----
  s = divider('Dashboards', 'One structure for everyone. Each person sees only what their job needs.', 'Dashboards');
  s = content('Same six steps on every dashboard', 'Dashboards');
  const six = [['Greeting', 'Your main buttons'], ['Four cards', 'Your key numbers'], ['Alerts', 'Only when something waits'], ['Work row', 'Two boxes for daily work'], ['Pictures', 'Charts or the rack map'], ['Lists', 'Main list, small boxes beside']];
  six.forEach((t, i) => {
    const y = 1.45 + i * 0.86;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.6, y, w: 4.6, h: 0.72, rectRadius: 0.1, fill: { color: i === 2 ? HEX.warnBg : HEX.bg }, line: { color: HEX.line, width: 1 } });
    s.addText([{ text: (i + 1) + '  ' + t[0] + '   ', options: { bold: true, color: C.text1 } }, { text: t[1], options: { color: HEX.muted } }], { x: 0.8, y, w: 4.3, h: 0.72, fontSize: 15, margin: 0, valign: 'middle', isTextBox: true });
  });
  const who = [[{ text: 'Person', options: { bold: true } }, { text: 'Cards', options: { bold: true } }, { text: 'Work row', options: { bold: true } }],
    [{ text: 'Office', options: { bold: true } }, 'Total, available, queue needs, low stock', 'Needs attention · next on the laser'],
    [{ text: 'Store', options: { bold: true } }, 'Total, low stock, leftovers, counts waiting', 'Short for the queue · last deliveries'],
    [{ text: 'Designers', options: { bold: true } }, 'My jobs, sheets cut, due or late, finished', 'My jobs at the laser · next on the laser'],
    [{ text: 'Owners', options: { bold: true } }, 'Cut this week, late, ruined, total', 'Laser this week · late or due today'],
    [{ text: 'Accounts', options: { bold: true } }, 'Owed, received, cut, ruined this month', 'Ledger in full · downloads']];
  s.addTable(who, { x: 5.6, y: 1.45, w: 7.15, colW: [1.35, 2.9, 2.9], fontSize: 12.5, color: C.text1, border: { type: 'solid', color: HEX.line, pt: 1 }, rowH: 0.78, valign: 'middle' });
  s.addText('A part someone does not need is left out and the rest moves up. Operators get the Laser Workspace instead.', { x: 5.6, y: 6.35, w: 7.15, h: 0.45, fontSize: 13, color: HEX.muted, margin: 0, isTextBox: true });

  s = content('Office dashboard: Jaise, Jithin, Aneesh', 'Dashboards');
  await shot(s, '02-dashboard-top', { x: 0.6, y: 1.4, w: 7.9, h: 5.4 });
  await shot(s, '06-shelf-drawer', { x: 8.8, y: 1.4, w: 1.9, h: 3.6 }, { caption: 'Click a shelf' });
  await shot(s, '07-lowstock-drawer', { x: 10.85, y: 1.4, w: 1.9, h: 3.6 }, { caption: 'Click a low line' });
  s.addText('Problems from the laser and approvals appear at the top when something waits. Every card and shelf can be clicked.', { x: 8.8, y: 5.45, w: 3.95, h: 1.2, fontSize: 13.5, color: C.text1, margin: 0, valign: 'top', isTextBox: true });

  s = content('Store, designers, owners, accounts', 'Dashboards');
  const four = [['32-store-band', 'Store: deliveries, racks, counts'], ['30-designer-band', 'Designers: their jobs at the laser'], ['33-owner-band', 'Owners: the week at a glance'], ['31-accountant-band', 'Accounts: ledger and downloads']];
  for (let i = 0; i < 4; i++) await shot(s, four[i][0], { x: 0.6 + (i % 2) * 6.2, y: 1.35 + Math.floor(i / 2) * 2.85, w: 5.95, h: 2.4 }, { caption: four[i][1] });

  s = content('Watch: a tour of the office dashboard', 'Dashboards');
  await video(s, 'dashboard', { x: 1.9, y: 1.35, w: 9.5, h: 5.2 }, 'scrolling the dashboard, opening a shelf, searching, the bell');

  // ---- Laser ----
  s = divider('At the laser', 'Rahul, Siva, Jishan and Satya, on the laser PC.', 'Laser');
  s = content('Cutting a sheet', 'Laser');
  await shot(s, '41-laser-picked', { x: 0.6, y: 1.4, w: 7.4, h: 5.3 });
  steps(s, ['Read the card: job, company, program, material, thickness, size.', 'Take the sheet. Click the rack it came from, or the leftover (FT-…), or a bigger sheet if the size is out.', 'Cut it.',
    'Click Cut done. One sheet comes off stock now, not before.', 'Usable piece left? Measure it, name it, write the name on it. Otherwise: No leftover, close.'], { x: 8.35, y: 1.5, w: 4.4, h: 5.2 }, 15);
  s.addNotes('The operator never changes the order. The system never picks the other company\'s rack by itself.');

  s = content('Watch: a cut at the laser', 'Laser');
  await video(s, 'laser', { x: 1.9, y: 1.35, w: 9.5, h: 5.2 }, 'picking rack A0, Cut done, naming leftover FT-6, Report a problem');

  s = content('When it doesn’t go to plan', 'Laser');
  await shot(s, '44-report-problem', { x: 0.6, y: 1.4, w: 3.9, h: 2.9 });
  await shot(s, '46-ruined', { x: 4.72, y: 1.4, w: 3.9, h: 2.9 });
  await shot(s, '40-laser', { x: 8.84, y: 1.4, w: 3.9, h: 2.9 });
  const lw = [['Report a problem', 'Sheet not in the rack, program, machine, website, other. The office is told at once and marks it solved.'],
    ['Sheet ruined', 'Give a reason. The sheet comes off stock as scrap and does not count as cut, so the program still needs a replacement.'],
    ['Other company’s rack', 'An orange warning; the button says it borrows. Confirming records a loan and tells the managers.']];
  lw.forEach((t, i) => s.addText([{ text: t[0] + '\n', options: { bold: true, fontSize: 16, color: C.text1 } }, { text: t[1], options: { fontSize: 13.5, color: HEX.muted } }],
    { x: 0.6 + i * 4.12, y: 4.75, w: 3.9, h: 1.9, margin: 0, valign: 'top', isTextBox: true }));

  // ---- Jobs ----
  s = divider('Jobs and the queue', 'The office decides what is cut, and in which order.', 'Jobs');
  s = content('Adding a job', 'Jobs');
  steps(s, ['Jobs → choose the company, type the job name exactly as Lantek prints it.', 'Dispatch date, and the designer to tell when it is cut.', 'One line per Lantek program: number, grade, thickness, size, sheets, priority. Each line shows the stock now.',
    'Add job to queue. Not enough sheets? A red box says so: add it anyway, or go back.'], { x: 0.6, y: 1.5, w: 4.9, h: 5.2 }, 15);
  await shot(s, '45-oos-alert', { x: 5.85, y: 1.4, w: 6.9, h: 5.3 });

  s = content('Watch: adding a job that is short of sheets', 'Jobs');
  await video(s, 'addjob', { x: 1.9, y: 1.35, w: 9.5, h: 5.2 }, 'program 05, SS316 2 mm 5x10, 6 sheets, the stock warning, then the queue');

  s = content('The laser queue', 'Jobs');
  await shot(s, '10-queue', { x: 0.6, y: 1.4, w: 7.9, h: 5.3 });
  bullets(s, ['Order: dispatch date first, then priority.', 'A job dispatching today becomes Urgent by itself.', 'Only the office changes priority.', 'Problems from the laser show on their line, with Mark solved.', 'Cut done… lets the office confirm a cut too.'], { x: 8.85, y: 1.5, w: 3.9, h: 5.2 }, 15);

  // ---- Stock ----
  s = divider('Stock', 'Deliveries, counts and corrections: every change has a record.', 'Stock');
  s = content('Stock In: receiving a delivery', 'Stock');
  await shot(s, '14-stockin', { x: 0.6, y: 1.4, w: 6.0, h: 4.4 }, { caption: 'Receive sheets' });
  await shot(s, '15-import', { x: 6.85, y: 1.4, w: 5.9, h: 4.4 }, { caption: 'Import from Excel' });
  s.addText('Choose company, material, thickness, size and the rack you put them on; type the quantity and the delivery note; Add full sheets. Or import many lines from the Excel template: a bad row stops the import and is named with its row number.',
    { x: 0.6, y: 6.15, w: 12.15, h: 0.7, fontSize: 13.5, color: C.text1, margin: 0, isTextBox: true });

  s = content('Watch: a delivery and a rack count', 'Stock');
  await video(s, 'store', { x: 1.9, y: 1.35, w: 9.5, h: 5.2 }, 'Franklin receives 10 sheets into A0, then counts rack A1');

  s = content('Counts and corrections', 'Stock');
  await shot(s, '16-count', { x: 0.6, y: 1.4, w: 6.0, h: 4.0 }, { caption: 'Stock Count' });
  await shot(s, '19-movement', { x: 6.85, y: 1.4, w: 5.9, h: 4.0 }, { caption: 'Stock Movement, with Correct' });
  s.addText([{ text: 'Count a rack: ', options: { bold: true } }, { text: 'a matching count is recorded straight away; a different one waits for a manager.   ' },
    { text: 'Wrong rack? ', options: { bold: true } }, { text: 'Stock Movement → Correct, with a reason, then receive again on the right rack.' }], { x: 0.6, y: 5.95, w: 12.15, h: 0.8, fontSize: 14, color: C.text1, margin: 0, isTextBox: true });

  s = content('Leftover sheets', 'Stock');
  await shot(s, '13-leftovers', { x: 0.6, y: 1.4, w: 7.4, h: 5.3 });
  await card(s, 8.35, 1.4, 4.4, 1.6, 'LuSearch', 'Does a leftover fit?', 'Part width and length: Find smallest fit, with the safety margin added.');
  await card(s, 8.35, 3.2, 4.4, 1.6, 'LuTag', 'Name a new leftover', 'Size and section: the next name for that material and thickness, to write on the piece.');
  await card(s, 8.35, 5.0, 4.4, 1.6, 'LuMove', 'On each piece', 'Move to a section, correct the size, find by name, scrap.');

  // ---- Companies & records ----
  s = divider('Between the companies, and the records', 'Loans, approvals, reports and who did what.', 'Records');
  s = content('Loans between Fastrack and PROMED', 'Records');
  await shot(s, '17-loans', { x: 0.6, y: 1.4, w: 7.0, h: 5.3 });
  steps(s, ['Ask to borrow: who, from whom, which sheet, how many, why.', 'A manager approves under Approvals and picks the rack. The sheets move.', 'Pay back on the open loan, in parts if needed. A manager confirms; the balance goes down.'], { x: 7.95, y: 1.5, w: 4.8, h: 3.4 }, 15);
  await shot(s, '18-approvals', { x: 7.95, y: 4.65, w: 4.8, h: 2.0 }, { caption: 'Approvals' });

  s = content('Reports and the activity log', 'Records');
  await shot(s, '20-reports', { x: 0.6, y: 1.4, w: 6.0, h: 4.4 }, { caption: 'Reports: day, month, 3 or 6 months, year; Excel or PDF' });
  await shot(s, '21-activity', { x: 6.85, y: 1.4, w: 5.9, h: 4.4 }, { caption: 'Activity log: who changed what, with quick filters' });
  s.addText('Owners, the office and accounts read reports for any period and download them. The activity log shows every account, catalog, job, priority and approval change, with self-approved actions, reopened programs and corrections one click away.',
    { x: 0.6, y: 6.1, w: 12.15, h: 0.75, fontSize: 13.5, color: C.text1, margin: 0, isTextBox: true });

  s = content('Setting up: the Admin and the office', 'Records');
  const setup = [['22-catalog-tall', 'Catalog: materials, thicknesses, sizes; racks and sections (Admin)'], ['23-settings-tall', 'Settings: leftover margin, low-stock levels'], ['24-users-tall', 'Users: accounts, roles, passwords (Admin)'], ['25-backups-tall', 'Backups: nightly, with a copy off the PC (Admin)']];
  for (let i = 0; i < 4; i++) await shot(s, setup[i][0], { x: 0.6 + i * 3.1, y: 1.35, w: 2.9, h: 4.55 }, { caption: setup[i][1], capH: 0.7, capW: 2.9 });

  // ---- Help ----
  s = content('Notices, and when something goes wrong', 'Records');
  await shot(s, '04-bell', { x: 0.6, y: 1.4, w: 3.6, h: 3.4 }, { caption: 'The bell and background alerts' });
  const help = [[{ text: 'You see', options: { bold: true } }, { text: 'Do this', options: { bold: true } }],
    ['Offline / Connection lost', 'Wait: it reconnects and refreshes by itself. Don’t enter again what you saved.'],
    ['Password not right', 'Use name@role. After several tries wait 15 minutes, or ask Jaise to reset it.'],
    ['Sheet not in the rack', 'Operator: Report a problem. Office: check, then Stock Count.'],
    ['Delivery on the wrong rack', 'Stock Movement → Correct, then receive again.'],
    ['Office PC is down', 'Use the paper fallback log in the emergency guide; enter it later.']];
  s.addTable(help, { x: 4.55, y: 1.4, w: 8.2, colW: [2.6, 5.6], fontSize: 13, color: C.text1, border: { type: 'solid', color: HEX.line, pt: 1 }, rowH: 0.72, valign: 'middle' });
  s.addText('Pressing a button twice records it once. Stock can never go below zero.', { x: 4.55, y: 6.2, w: 8.2, h: 0.45, fontSize: 14, bold: true, color: HEX.green, margin: 0, isTextBox: true });

  // ---- Close ----
  s = divider('Before go-live', 'Five things to do on the real factory server.', 'Go-live');
  s = content('Five things before real stock goes in', 'Go-live');
  const golive = [['LuUsers', 'Create real accounts', 'Under Users, one per person, each with a temporary password. Delete the demo accounts.'],
    ['LuBoxes', 'Set up the racks', 'Jaise sets A0–A9, B0–B7, C1–C7 and the leftover sections in Catalog.'],
    ['LuPackagePlus', 'Enter the opening stock', 'Count every rack once, as opening stock or with the Excel template; register the leftover pieces.'],
    ['LuDatabaseBackup', 'Switch on backups', 'Nightly backup, with a copy to a USB drive or another computer.'],
    ['LuKeyRound', 'Ask IT for https', 'A certificate lets Windows pop-up alerts and phones work fully.']];
  for (let i = 0; i < 5; i++) await card(s, 0.6 + (i % 3) * 4.12, 1.45 + Math.floor(i / 3) * 2.65, 3.9, 2.4, golive[i][0], golive[i][1], golive[i][2]);
  s.addText('The full step-by-step guide is in the Fastrack Inventory User Guide (PDF).', { x: 8.84, y: 4.6, w: 3.9, h: 2.0, fontSize: 15, color: C.text1, margin: 0, valign: 'middle', isTextBox: true });

  await pres.writeFile({ fileName: __dirname + '/Fastrack Inventory Training.pptx' });
  await applyTheme(__dirname + '/Fastrack Inventory Training.pptx', THEME);
  console.log('written');
})().catch(e => { console.error(e); process.exit(1); });
