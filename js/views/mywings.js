// myWings, a School paper: copies of UNF's myWings pages at 1920 px wide, scaled to the window.
//   #/v/mywings          the home page (1920×941, fits the window)
//   #/v/mywings/student           Student in the side menu: Student Resources, Student Advising tab (scrolls, like the real page)
//   #/v/mywings/student/schedule  the same page with the Schedule tab: the week, in the real tab's look (js/views/mywings-schedule.js)
//   #/v/mywings/bill, /bill/account  the My Bill tile's pages: UNF's billing site, Overview and My Account (js/views/mywings-bill.js)
//   #/v/mywings/student/records, /student/registration, /student/bill  Records, the Registration and My Bill tabs
//   #/v/mywings/banner, /transcript(/view|/print), /finaid, /parking(/vehicles|/permits)  pages of their own
//   (the last two lines: js/views/mywings-pages.js, from the 2026-12-18 references)
// Text and pictures come from js/mywings.js (private file). Tiles that have a page here open it: Canvas, Degree Works,
// the calendar tile (Schedule); on Student, Final Grades, Schedule and My Degree Evaluation.
import { esc, toast } from '../ui.js';
import { loadMyWings, pullMyWings, keepMyWings } from '../mywings.js';
import { SIDE, TILE, ST } from '../mywings-icons.js';
import { renderMyWingsSchedule } from './mywings-schedule.js';
import { renderBill } from './mywings-bill.js';
import { loadUnf } from '../unf.js';
import { recordsHtml, registrationHtml, billTabHtml, renderPage, termNow, canvasName } from './mywings-pages.js';
import { FA } from '../mywings-fa.js';
import { fmtTime } from '../unf.js';

const FONTS = 'https://fonts.googleapis.com/css2?family=Hind:wght@400;500;600;700&family=Montserrat:ital,wght@0,500;0,600;0,700;1,700&display=swap';
const CHEV = '<svg class="mw-chev" viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2l6 6-6 6" fill="none" stroke="#fff" stroke-width="2"/></svg>';

// side menu: [icon, label, text left, grey row, link]
const SIDE_TOP = [['home', 'Home', 42, true, '#/v/mywings'], ['search', 'Search', 42, true], ['quick', 'Quicklinks', 42, true]];
const SIDE_RES = [['employee', 'Employee', 46, false], ['student', 'Student', 46, false, '#/v/mywings/student']]; // Employee: on this account, not in the 2026-12 refs
const SIDE_CON = [['alerts', 'Alerts'], ['career', 'Career Services'], ['dining', 'Dining'], ['emergency', 'Emergency Info'], ['directory', 'Employee Directory'],
  ['events', 'Events'], ['healthy', 'Healthy Ospreys'], ['its', 'ITS Help'], ['library', 'Library'], ['map', 'Map'], ['news', 'News'], ['osprey', 'Osprey 1Card'],
  ['studentlife', 'Student Life']];
// 2026-12 layout (notes-ref/SChool/mywings/homepage.png): a white top bar, then the menu and a grid of 160px tiles on a 170px step
const HEAD_H = 71;
const HOME_H = 1111; // the page runs past one screen (Explore Study Abroad), so home scrolls like the Student page
const PULSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 13h5l2.2-5 3.6 10 2.6-7 1.6 2H23" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg>';
const COL = (i) => 318 + i * 170; const ROW = (i) => 81 + i * 170;
const QL = [['q_cal', 'Academic Calendar', 3, null], ['q_award', 'Academic Works<br>(Scholarships)', 2, null], ['q_fa', 'Financial Aid', 7, null],
  ['q_meal', 'Meal Memberships', 3, null], ['q_canvas', 'Canvas', 3, '#/v/school']];

// Student page
const ST_MIN = 941; // the Student page is at least one screen tall at 1920 wide; it grows with its tab's content
const ST_END = 60; // room under the content for the app's bottom bar
const ST_SUB = [['house', 'Student Resources', '#/v/mywings/student'], ['box-archive', 'Records', '#/v/mywings/student/records'], ['nest', 'myNest'], ['file-lines', 'Forms &amp; Appeals'], ['laptop-code', 'Training &amp; Digital Badging']];
const ST_TILES = [['user', 'Banner Self<br>Service', '#/v/mywings/banner'], ['car', 'Parking', '#/v/mywings/parking'], ['file-lines', 'Order<br>Transcripts'], ['chart-line', 'My Trends'],
  ['user-doctor', 'SHS Patient<br>Portal'], ['money-check-dollar', 'Financial Aid', '#/v/mywings/finaid'], ['hourglass-half', 'OneStop Q-<br>UNF'], ['house-user', 'myHousing'], ['briefcase', 'Jobs at UNF'], ['chart-simple', 'My Grades', '#/v/unf-grades']];
// [icon, label, link, tab id when the tab's content is shown here]
const ST_TABS = [['graduation-cap', 'Advising', '#/v/mywings/student', 'advising'], ['rectangle-list', 'Registration', '#/v/mywings/student/registration', 'registration'],
  ['calendar-days', 'My Schedule', '#/v/mywings/student/schedule', 'schedule'], ['moneybill', 'My Bill', '#/v/mywings/student/bill', 'bill']];
// the offices the Student Advising tab lists (UNF's own list; only the first four were in the reference)
const ST_OFFICES = ['First-Year Advising Office', 'Brooks College of Health Advising', 'Coggin College of Business Advising', 'Coggin College of Business Graduate Program Advising',
  'College of Arts and Sciences Advising', 'College of Computing, Engineering and Construction Advising', 'College of Education and Human Services Advising', 'Hicks Honors College Advising'];

// The private file is pulled from GitHub at most every few minutes, not on every tab click (each pull that differed redrew the
// page a second time). The Student page keeps its scroll when you move between its tabs.
const PULL_EVERY = 5 * 60 * 1000;
let lastPull = 0;
let studentScroll = null; // scrollTop of the Student page when it was left for another Student tab

export async function render(root, { noteId, part } = {}) {
  const student = noteId === 'student';
  const bill = noteId === 'bill'; // the My Bill tile's pages, drawn by js/views/mywings-bill.js
  const own = ['banner', 'transcript', 'finaid', 'parking', 'canvas'].includes(noteId); // pages of their own (js/views/mywings-pages.js)
  const tab = student && ['schedule', 'registration', 'bill', 'records'].includes(part) ? part : 'advising';
  const unf = await loadUnf(); // home: Upcoming Classes + Canvas; Student tabs; own pages
  // Hind + Montserrat come with the app's main font link (index.html, m/index.html); add them here only if a page lacks them
  if (![...document.querySelectorAll('link[rel=stylesheet]')].some((x) => x.href.includes('family=Hind'))) {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = FONTS;
    document.head.appendChild(l);
  }
  let d = await loadMyWings();

  // drawn icons first (sharp at any size), then the private file's pictures (logos, banners, photo), else an empty box
  const im = (k, style, alt = '') => (TILE[k] ? `<span class="mw-a mw-svg" style="${style}">${TILE[k]}</span>` : d?.img?.[k] ? `<img class="mw-a" style="${style}" src="${d.img[k]}" alt="${esc(alt)}">` : `<i class="mw-a mw-ph" style="${style}"></i>`);
  const tag = (href) => (href ? 'a' : 'div');
  const sideRow = ([k, label, left, bold, href], top) =>
    `<${tag(href)} class="mw-si${bold ? ' b' : ''}${k === 'student' && student ? ' on' : ''}" style="top:${top}px"${href ? ` href="${href}"` : ''}><span class="mw-a mw-sic">${k === 'healthy' ? PULSE : SIDE[`s_${k}`] || ''}</span><span style="left:${left}px">${label}</span></${tag(href)}>`;

  function html() {
    const b = d?.bill || { rows: [], total: '', note: '' };
    const c = d?.calendar || {};
    const a = d?.advisor || {};
    const res = SIDE_RES.length;
    const conTop = 113 + 36 + res * 36; // the My Content bar (menu tops are under the 71px top bar)
    return `<div class="mw-stage${student ? ' is-st' : ''}" id="mw-stage" style="height:${student ? ST_MIN : HOME_H}px">
    <header class="mw-head"><span class="mw-hic">${FA.h_chat}${FA.h_share}${FA.h_search}${student ? '' : FA.h_clone}</span>
      <a class="mw-hlogo" href="#/v/mywings" aria-label="myWings home">${d?.img?.logo ? `<img src="${d.img.logo}" alt="myWings">` : 'myWings'}</a><span class="mw-hdown">${FA.h_down}</span></header>
    <nav class="mw-side" aria-label="myWings menu">
      ${SIDE_TOP.map((r, i) => sideRow(r, [8, 43, 80][i])).join('')}
      <div class="mw-sh" style="top:113px">My Resources</div>
      ${SIDE_RES.map((r, i) => sideRow(r, 149 + i * 36)).join('')}
      <div class="mw-sh" style="top:${conTop}px">My Content</div>
      ${SIDE_CON.map(([k, l], i) => sideRow([k, l, 46, false], conTop + 36 + Math.round(i * 35.7))).join('')}
      ${d ? '' : `<div class="mw-need" style="top:${conTop + 520}px">Your details and pictures load from <b>mywings.json</b> in your private data repo (School → Edit → Sync &amp; files).<label>Or open the file here<input type="file" accept=".json,application/json" data-mw-file hidden></label></div>`}
    </nav>
    ${student ? studentHtml() : homeHtml(b, c, a)}
  </div>`;
  }

  // the School data's classes: the next three meetings this week (Upcoming Classes), the current term's courses (Canvas)
  const DAYS = ['U', 'M', 'T', 'W', 'R', 'F', 'S'];
  const DAYNAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function upcoming() {
    if (!unf) return [];
    const live = new Set(unf.terms.filter((t) => t.status === 'inprogress').map((t) => t.name));
    const now = new Date();
    const out = [];
    for (let k = 0; k < 7 && out.length < 3; k++) {
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k);
      const list = unf.schedule.filter((m) => live.has(m.term) && !m.online && m.start && m.days.includes(DAYS[day.getDay()]))
        .map((m) => { const [h, mi] = m.start.split(':').map(Number); return { m, at: new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, mi) }; })
        .filter((x) => x.at > now).sort((x, y) => x.at - y.at);
      out.push(...list.slice(0, 3 - out.length));
    }
    return out;
  }
  const until = (at) => { const h = Math.round((at - Date.now()) / 3600000); return h < 1 ? 'Soon' : h < 24 ? `In ${h} hour${h === 1 ? '' : 's'}` : `In ${Math.round(h / 24)} day${h < 36 ? '' : 's'}`; };
  function canvasCourses() {
    const t = unf?.terms.find((x) => x.name === termNow(unf));
    return t ? t.courses.map((c) => canvasName(t, c)) : [];
  }
  const pic = (k, style, alt) => (d?.img?.[k] ? `<img class="mw-a" style="${style}" src="${d.img[k]}" alt="${esc(alt)}">` : `<i class="mw-a mw-ph" style="${style}"></i>`);
  const box = (x, y, w, h, inner, cls = '', href = '') => `<${href ? `a href="${href}"` : 'div'} class="mw-t${cls ? ` ${cls}` : ''}" style="left:${COL(x)}px;top:${ROW(y)}px;width:${w}px;height:${h}px">${inner}</${href ? 'a' : 'div'}>`;

  function homeHtml(b, c, a) {
    const up = upcoming();
    const u = up[0];
    const courses = canvasCourses();
    const w = d?.wellness || {};
    const cl = d?.clubs || { mine: [], explore: [] };
    const ab = d?.abroad || {};
    const billRows = b.rows.slice(0, 2);
    return `
    ${box(0, 0, 160, 160, `${im('clip', 'left:31px;top:6px;width:100px;height:108px')}
      <div class="mw-a mw-lab" style="left:0;top:116px;width:158px;font-size:15px;line-height:21px">${d?.actions ?? 0} Actions<br>${d?.holds ?? 0} Holds</div>`)}
    <div class="mw-car" style="left:${COL(1)}px;top:${ROW(0)}px" data-car="${esc(JSON.stringify(['car3', 'car1'].filter((k) => d?.img?.[k])))}">${pic('car3', 'left:0;top:0;width:330px;height:160px', 'See what’s happening at MOCA Jacksonville')}<button type="button" class="mw-cb p" aria-label="Previous"></button><button type="button" class="mw-cb n" aria-label="Next"></button></div>
    <div class="mw-car" style="left:${COL(3)}px;top:${ROW(0)}px" data-car="${esc(JSON.stringify(['car4', 'car2'].filter((k) => d?.img?.[k])))}">${pic('car4', 'left:0;top:0;width:330px;height:160px', 'UNF news')}<button type="button" class="mw-cb p" aria-label="Previous"></button><button type="button" class="mw-cb n" aria-label="Next"></button></div>
    ${box(5, 0, 160, 160, `${im('polls', 'left:24px;top:8px;width:130px;height:96px')}<div class="mw-a mw-lab" style="left:0;top:124px;width:158px;font-size:15px">Quick Polls</div>`)}
    ${box(6, 0, 330, 500, `<div class="mw-qlh">Quicklinks</div>
      ${QL.map(([k, label, it, href], i) => `<${tag(href)} class="mw-ql" style="top:${35 + i * 51}px${i === QL.length - 1 ? ';border-bottom:2px solid #7f96a1;height:52px' : ''}"${href ? ` href="${href}"` : ''}>${im(k, `left:10px;top:${it + 4}px;width:40px;height:40px`)}<span style="top:${label.includes('<br>') ? 6 : 14}px">${label}</span>${CHEV}</${tag(href)}>`).join('')}
      <div class="mw-qlf">Set Favorites &amp; See More</div>`)}
    ${box(8, 0, 160, 160, `<i class="mw-a" style="left:79px;top:0;width:1px;height:158px;background:#c9d3de"></i><i class="mw-a" style="left:0;top:79px;width:158px;height:1px;background:#c9d3de"></i>
      ${im('o365', 'left:15px;top:4px;width:48px;height:52px', 'Office365')}<b class="mw-a" style="left:0;top:61px;width:79px">Office365</b>
      ${im('onedrive_logo', 'left:84px;top:8px;width:70px;height:44px', 'OneDrive')}<b class="mw-a" style="left:80px;top:61px;width:78px">OneDrive</b>
      <a class="mw-a" href="#/v/mywings/bill" style="left:0;top:80px;width:79px;height:78px"><span class="mw-a mw-svg" style="left:18px;top:4px;width:42px;height:54px">${TILE.bill_big}</span><b class="mw-a" style="left:0;top:62px;width:79px">My Bill</b></a>
      <span class="mw-a mw-svg" style="left:92px;top:86px;width:52px;height:50px">${TILE.alert}</span><b class="mw-a" style="left:80px;top:142px;width:78px">Alerts</b>`, 'mw-off')}

    ${im('email', `left:${COL(0)}px;top:${ROW(1)}px;width:160px;height:160px`, 'Email').replace('mw-a', 'mw-a mw-pic')}
    ${box(1, 1, 330, 160, `<div class="mw-a mw-wt">Student Wellness Center</div><div class="mw-a mw-pill">${FA.pause}${esc(w.status || 'Stable')}</div>
      <div class="mw-a mw-wb" style="left:8px;top:32px;width:200px;height:116px"><small style="top:22px">ESTIMATED ACTUAL</small><b style="top:34px">${esc(w.actual || '—')}</b><small style="top:74px">FORECAST</small><b style="top:86px">${esc(w.forecast || '—')}</b></div>
      <div class="mw-a mw-wb" style="left:214px;top:32px;width:106px;height:116px"><span class="mw-a" style="right:10px;top:8px;width:16px;height:16px">${FA.chartcol}</span><b style="top:38px;font-size:13px;line-height:14px">View<br>Dashboard</b><small style="top:68px;font-size:7.5px;line-height:8px;letter-spacing:0">Open detailed<br>chart</small></div>
      <div class="mw-a mw-dots" style="left:0;top:148px;width:328px"><i class="on"></i><i></i><i></i></div>`)}
    ${box(3, 1, 330, 160, `${im('lib_book', 'left:12px;top:7px;width:66px;height:56px')}
      <div class="mw-a" style="left:84px;top:20px;font-size:17px;line-height:14px;color:#6fd0ef">my</div>
      <div class="mw-a" style="left:82px;top:34px;font-size:21px">Library Account</div>
      ${im('lib_req', 'left:16px;top:77px;width:78px;height:56px')}${im('lib_over', 'left:126px;top:77px;width:78px;height:56px')}${im('lib_due', 'left:236px;top:77px;width:78px;height:56px')}
      <div class="mw-a mw-lab" style="left:0;top:137px;width:110px">Requests</div><div class="mw-a mw-lab" style="left:110px;top:137px;width:110px">Overdue</div><div class="mw-a mw-lab" style="left:220px;top:137px;width:110px">Due Soon</div>`)}
    ${box(5, 1, 160, 160, `<span class="mw-a mw-bi">$</span><div class="mw-a" style="left:28px;top:8px;font-size:14px;font-weight:700">My Bill</div>
      ${billRows.map(([l, v], i) => `<div class="mw-a mw-br" style="top:${34 + i * 19}px"><span>${esc(l.replace(/:$/, ''))}</span><span>${esc(v)}</span></div>`).join('')}
      ${b.rows.length > 2 ? `<div class="mw-a" style="left:8px;top:${34 + billRows.length * 19}px;font-size:9.5px;color:#6fb6f2">+${b.rows.length - 2} more</div>` : ''}
      <div class="mw-a mw-br t" style="top:120px"><span>Total</span><span>${esc(b.total)}</span></div>
      <div class="mw-a" style="right:8px;top:140px;font-size:8.5px;color:#c9d3de">*${esc(b.note || 'not including aid')}</div>`, 'mw-billt', '#/v/mywings/bill')}
    ${im('aihub', `left:${COL(8)}px;top:${ROW(1)}px;width:160px;height:330px`, 'AI Hub: Copilot, Gemini, Notebook, Adobe, Zoom, AI@UNF').replace('mw-a', 'mw-a mw-pic')}

    ${box(0, 2, 330, 160, `<div class="mw-a" style="left:8px;top:8px;font-size:17px;font-weight:700">Upcoming Classes</div>
      <span class="mw-a" style="left:274px;top:8px;width:38px;height:42px;color:#29b0e0">${FA.calday}</span>
      ${u ? `<div class="mw-a mw-uc" style="top:36px;font-weight:700;font-size:15px">${esc(u.m.title)}</div>
        <div class="mw-a mw-uc" style="top:60px">${DAYNAME[u.at.getDay()]} at ${esc(fmtTime(u.m.start))}-${esc(fmtTime(u.m.end))}</div>
        <div class="mw-a mw-uc" style="top:83px">${u.m.building ? `Blg ${esc(u.m.building)} / Rm ${esc(u.m.room)}` : ''}</div>
        <div class="mw-a" style="left:250px;top:66px;width:72px;text-align:center;font-size:13px">${until(u.at)}</div>`
        : '<div class="mw-a mw-uc" style="top:50px">No upcoming classes this week.</div>'}
      <span class="mw-a mw-arr" style="left:8px;top:126px">${FA.cprev}</span><span class="mw-a mw-arr" style="left:297px;top:126px">${FA.cnext}</span>
      <div class="mw-a mw-dots" style="left:0;top:136px;width:328px">${(up.length ? up : [0]).map((_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</div>`, 'mw-upc', '#/v/unf-schedule')}
    ${box(2, 2, 330, 500, `${pic('cv_nav', 'left:0;top:0;width:60px;height:420px', 'Canvas menu: Dashboard, Courses, Messages, Groups, Grades')}
      ${d?.canvas?.courses ? `<b class="mw-a mw-cvb" style="left:33px;top:86px">${d.canvas.courses}</b>` : ''}${d?.canvas?.groups ? `<b class="mw-a mw-cvb" style="left:33px;top:253px">${d.canvas.groups}</b>` : ''}
      <span class="mw-a mw-cvp" style="left:8px;top:428px">${FA.avatar || ''}</span><div class="mw-a" style="left:0;top:480px;width:60px;text-align:center;font-size:10px;font-weight:600">Profile</div>
      ${pic('canvas_logo', 'left:64px;top:6px;width:150px;height:46px', 'canvas Student')}<span class="mw-a" style="left:301px;top:24px;width:20px;height:16px;color:#fff">${FA.eye}</span>
      <a class="mw-a mw-cvl" href="#/v/mywings/canvas" style="left:60px;top:62px;width:268px;height:436px">${courses.map((t) => `<div>${esc(t)}</div>`).join('') || '<div>No courses this term.</div>'}</a>`, 'mw-cv')}
    ${box(4, 2, 330, 330, `${im('ms_logo', 'left:10px;top:12px;width:24px;height:24px')}
      <div class="mw-a" style="left:42px;top:16px;font-size:15px;font-weight:500">Microsoft 365</div>
      <div class="mw-box" style="left:10px;top:44px;width:69px;height:66px">${im('outlook_logo', 'left:12px;top:5px;width:44px;height:38px', 'Outlook')}${d?.unread ? `<b class="mw-a mw-badge">${d.unread}</b>` : ''}<b class="mw-a mw-boxl" style="top:47px">Email</b></div>
      <div class="mw-box" style="left:10px;top:115px;width:69px;height:67px">${im('onedrive_logo', 'left:6px;top:6px;width:56px;height:35px', 'OneDrive')}<b class="mw-a mw-boxl" style="top:48px">OneDrive</b></div>
      ${(d?.mail || []).map(([f, s2], i) => `<div class="mw-mail" style="top:${44 + i * 45}px"><b>&gt; ${esc(f)}</b><i>${esc(s2)}</i></div>`).join('')}
      <div class="mw-a" style="left:9px;top:193px;font-size:13.5px;font-weight:500">My Recent Documents</div>
      ${(d?.docs || []).map((n, i) => `<div class="mw-doc" style="top:${217 + i * 37.5}px">${im(`doc${i + 1}`, 'left:4px;top:3px;width:26px;height:26px')}<span>${esc(n)}</span></div>`).join('')}`)}

    ${box(0, 3, 330, 160, `<div class="mw-a" style="left:9px;top:31px;font-size:15px;font-weight:500">My Advisor</div>
      ${im('nest_logo', 'left:116px;top:8px;width:100px;height:37px', 'myNest')}
      <div class="mw-a" style="left:8px;top:52px;width:232px;height:98px;background:#24394f"></div>
      ${im('adv_photo', 'left:33px;top:54px;width:68px;height:68px;border-radius:50%')}
      <div class="mw-a" style="left:110px;top:55px;width:128px;line-height:14px;overflow-wrap:break-word">
        <div style="font-size:13px;font-weight:700">${esc(a.name || '')}</div><div style="margin-top:3px;font-size:12.5px;font-weight:600">${esc(a.title || '')}</div></div>
      ${im('adv_mail', 'left:127px;top:118px;width:32px;height:28px')}${im('adv_cal', 'left:167px;top:116px;width:32px;height:32px')}
      <div class="mw-nest" style="left:244px;top:52px"></div>${im('nest_small', 'left:245px;top:55px;width:76px;height:48px')}
      <a class="mw-nest" href="#/v/unf" style="left:244px;top:104px" aria-label="Degree Works">${im('dw_apple', 'left:1px;top:3px;width:76px;height:46px')}</a>`)}
    ${box(6, 3, 330, 330, `<div class="mw-a" style="left:80px;top:7px;width:238px;text-align:center;font-size:13px;font-weight:700">My Student Clubs</div>
      ${pic('perch', 'left:8px;top:24px;width:66px;height:62px', 'Perch Portal')}
      <div class="mw-a mw-clb">${cl.mine.length ? cl.mine.map((x) => esc(x)).join('<br>') : 'No groups yet<br>Explore some below!'}</div>
      <div class="mw-a" style="left:9px;top:98px;font-size:13px;font-weight:700">Explore Groups Below</div>
      <span class="mw-a" style="left:278px;top:97px;width:16px;height:16px">${FA.shuffle}</span><span class="mw-a" style="left:304px;top:96px;width:15px;height:15px">${FA.ext}</span>
      ${cl.explore.map((n, i) => `<div class="mw-a mw-clr" style="top:${121 + i * 49}px">${pic(`club${i + 1}`, 'left:10px;top:8px;width:30px;height:30px;border-radius:50%', '')}<span>${esc(n)}</span>${FA.chevr}</div>`).join('')}`)}
    ${im('cwrap', `left:${COL(8)}px;top:${ROW(3)}px;width:160px;height:160px`, 'Canvas Wrapped').replace('mw-a', 'mw-a mw-pic')}

    ${box(0, 4, 330, 330, `<span class="mw-a" style="left:8px;top:9px;width:13px;height:13px">${FA.globe}</span><div class="mw-a" style="left:28px;top:6px;font-size:13px;font-weight:700">Explore Study Abroad</div>
      ${d?.img?.abroad ? pic('abroad', 'left:0;top:24px;width:328px;height:80px', ab.quote || 'Study Abroad') : `<div class="mw-a mw-abq">“${esc(ab.quote || '')}”<br><small>${esc(ab.by || '')}</small></div>`}`)}`;
  }

  function studentHtml() {
    const ic2 = (k) => ST[k] || FA[k] || '';
    const tag2 = (href) => (href ? `a href="${href}"` : 'span');
    return `
    <div class="st">
      <div class="st-crumb"><a href="#/v/mywings">Home</a><i>/</i>Student</div>
      <div class="st-row">
        <nav class="st-sub" aria-label="Student">${ST_SUB.map(([k, t, href], i) => {
          const on = tab === 'records' ? i === 1 : i === 0;
          const ic = k === 'nest' ? (d?.img?.nest_small ? `<img class="st-nest" src="${d.img.nest_small}" alt="">` : '<i class="st-nest"></i>') : ic2(k);
          return `<${href ? `a href="${href}"` : 'span'} class="st-si${on ? ' on' : ''}${k === 'nest' ? ' nest' : ''}"${on ? ' aria-current="page"' : ''}>${ic}${t}${k === 'nest' ? `<span class="st-ext">${FA.ext}</span>` : ''}</${href ? 'a' : 'span'}>`;
        }).join('')}</nav>
        <main class="st-main">${tab === 'records' ? `<div class="st-body mwr-body">${recordsHtml()}</div>` : `
          <div class="st-head">Student Resources</div>
          <div class="st-tiles">${ST_TILES.map(([k, t, href]) => `<${href ? `a href="${href}"` : 'span'} class="st-tile">${ic2(k)}<b${t.includes('<br>') ? '' : ' class="one"'}>${t}</b></${href ? 'a' : 'span'}>`).join('')}</div>
          <nav class="st-tabs">${ST_TABS.map(([k, t, href, id]) => `<${tag2(href)} class="st-tab${id === tab ? ' on' : ''}"${id === tab ? ' aria-current="page"' : ''}>${ic2(k)}${t}</${href ? 'a' : 'span'}>`).join('')}</nav>
          ${tab === 'schedule' ? '<section class="st-body st-sch" id="st-sch"></section>' : tab === 'registration' ? registrationHtml(d, unf) : tab === 'bill' ? billTabHtml(d, unf) : `<section class="st-body">
            <div class="st-btns"><span class="n">View My Advisor in myNest</span><span class="g">My Upcoming Appointments</span><a class="g" href="#/v/unf">My Degree Evaluation (Degree Works)</a></div>
            <div class="st-h">Advising</div>
            <div class="st-list">${ST_OFFICES.map((o) => `<div>${o}${FA.chevr}</div>`).join('')}</div>
            <div class="st-h">FloridaShines</div>
            <p class="st-p">FloridaShines is a website where a student can review a college's program requirements, retrieve current grades, review unofficial transcripts, run a degree audit, and much more. The website (formerly called <i>FLVC.org</i> and <i>FACTS.org</i>) is a service of the State University System of Florida and the Florida College System.</p>
            <span class="st-fs">Access FloridaShines</span>
          </section>`}`}
        </main>
      </div>
    </div>`;
  }

  const draw = () => {
    if (bill) return renderBill(root, { d, page: part === 'account' ? 'account' : 'overview' });
    if (own) return renderPage(root, { d, unf, page: noteId, part });
    root.innerHTML = `<div class="mw is-scroll" id="mw">${html()}<div class="mw-sizer" id="mw-sizer"></div></div>`;
    const stage = root.querySelector('#mw-stage');
    const sizer = root.querySelector('#mw-sizer');
    // the Schedule tab: the week from the School data, in the real tab's look
    const sch = root.querySelector('#st-sch');
    if (sch) renderMyWingsSchedule(sch, { data: unf });
    // home: the whole page fits the window; Student: fit the width and scroll down, like the real page. Its height follows the
    // tab's content (offsetTop/offsetHeight are layout sizes, before the scale).
    const body = root.querySelector('.st-body');
    // both pages fit the window's width and scroll down, like the real site (home runs past one screen since the 2026-12 layout).
    // The Student page's height follows its tab's content (offsetTop/offsetHeight are layout sizes, before the scale).
    let scale = 1;
    const fit = () => {
      const s = (root.querySelector('#mw')?.clientWidth || window.innerWidth || 1920) / 1920;
      scale = s;
      stage.style.transform = `scale(${s})`;
      const h = Math.max(student ? ST_MIN : HOME_H, Math.ceil((window.innerHeight || 941) / s), body ? body.offsetTop + body.offsetHeight + ST_END + HEAD_H : 0);
      stage.style.height = `${h}px`;
      sizer.style.height = `${Math.ceil(h * s)}px`;
    };
    fit();
    // the top bar and the menu stay put while the page scrolls under them (the real site scrolls only its content)
    const mw = root.querySelector('#mw');
    const pinned = [root.querySelector('.mw-head'), root.querySelector('.mw-side')];
    // They live in their own layer that sticks to the top of the scroller (CSS position: sticky), scaled like the page, so the
    // browser keeps them still while it scrolls. (Moving them back down in a scroll handler ran a frame late: they lagged.)
    const fixBox = document.createElement('div');
    fixBox.className = 'mw-fixbox';
    pinned.forEach((x) => { if (x) fixBox.appendChild(x); });
    const fixLayer = document.createElement('div');
    fixLayer.className = 'mw-fix';
    fixLayer.appendChild(fixBox);
    mw.prepend(fixLayer);
    const fitFix = () => { fixBox.style.transform = `scale(${scale})`; fixBox.style.height = `${Math.ceil(mw.clientHeight / scale)}px`; };
    fitFix();
    if (student && studentScroll != null) mw.scrollTop = studentScroll;
    // the two banner carousels: the arrows step through the pictures the private file has for them
    root.querySelectorAll('.mw-car').forEach((car) => {
      const keys = JSON.parse(car.dataset.car || '[]');
      let i = 0;
      car.addEventListener('click', (e) => {
        const btn = e.target.closest('.mw-cb');
        if (!btn || keys.length < 2) return;
        i = (i + (btn.classList.contains('n') ? 1 : keys.length - 1)) % keys.length;
        const img = car.querySelector('img');
        if (img) img.src = d.img[keys[i]];
      });
    });
    if (body && window.ResizeObserver) { ro?.disconnect(); ro = new ResizeObserver(() => fit()); ro.observe(body); } // term switch, sort
    root.querySelector('[data-mw-file]')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try { d = await keepMyWings(JSON.parse(await f.text())); draw(); } catch (err) { toast(err.message); }
    });
    return () => { fit(); fitFix(); };
  };
  let ro = null;
  let fit = draw();
  const onResize = () => fit();
  window.addEventListener('resize', onResize);

  // Newer copy from the private repo, when School sync is set up (redraw only if it really is newer).
  if (Date.now() - lastPull > PULL_EVERY) {
    lastPull = Date.now();
    pullMyWings().then((r) => { if (r && r.updatedAt !== d?.updatedAt && root.querySelector('#mw')) { d = r; fit = draw(); } }).catch(() => { lastPull = 0; });
  }

  return () => {
    window.removeEventListener('resize', onResize); ro?.disconnect();
    // leaving for another Student tab keeps the scroll; anywhere else starts at the top next time
    const goingTo = location.hash;
    studentScroll = student && /^#\/v\/mywings\/student(\/|$)/.test(goingTo) ? root.querySelector('#mw')?.scrollTop ?? null : null;
  };
}
