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
import { recordsHtml, registrationHtml, billTabHtml, renderPage } from './mywings-pages.js';

const FONTS = 'https://fonts.googleapis.com/css2?family=Hind:wght@400;500;600;700&family=Montserrat:ital,wght@0,500;0,600;0,700;1,700&display=swap';
const CHEV = '<svg class="mw-chev" viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2l6 6-6 6" fill="none" stroke="#fff" stroke-width="2"/></svg>';

// side menu: [icon, label, text left, grey row, link]
const SIDE_TOP = [['home', 'Home', 42, false, '#/v/mywings'], ['search', 'Search', 42, true], ['quick', 'Quicklinks', 42, false]];
const SIDE_RES = [['employee', 'Employee', 46, false], ['student', 'Student', 46, true, '#/v/mywings/student']];
const SIDE_CON = [['alerts', 'Alerts', true], ['career', 'Career Services', false], ['dining', 'Dining', true], ['emergency', 'Emergency Info', false],
  ['directory', 'Employee Directory', true], ['events', 'Events', false], ['its', 'ITS Help', true], ['library', 'Library', false], ['map', 'Map', true],
  ['news', 'News', false], ['osprey', 'Osprey 1Card', true], ['studentlife', 'Student Life', false]];
const SIDE_CON_TOP = [318, 350, 382, 413, 445, 477, 510, 541, 574, 606, 638, 670];
const QL = [['q_cal', 'Academic Calendar', 3, null], ['q_award', 'Academic Works<br>(Scholarships)', 2, null], ['q_fa', 'Financial Aid', 7, null],
  ['q_meal', 'Meal Memberships', 3, null], ['q_canvas', 'Canvas', 3, '#/v/school']];

// Student page
const ST_MIN = 941; // the Student page is at least one screen tall at 1920 wide; it grows with its tab's content
const ST_END = 60; // room under the content for the app's bottom bar
const ST_SUB = [['house', 'Student Resources', '#/v/mywings/student'], ['box-archive', 'Records', '#/v/mywings/student/records'], ['wrench', 'Academic Support'], ['file-lines', 'Forms'], ['display', 'Training &amp; Development']];
const ST_TILES = [['user', 'Banner Self<br>Service', '#/v/mywings/banner'], ['car', 'Parking', '#/v/mywings/parking'], ['file-lines', 'Order<br>Transcripts'], ['chart-line', 'My Trends'],
  ['user-doctor', 'SHS Patient<br>Portal'], ['money-check-dollar', 'Financial Aid', '#/v/mywings/finaid'], ['hourglass-half', 'OneStop Q-<br>UNF'], ['house-user', 'myHousing']];
// [icon, label, link, tab id when the tab's content is shown here]
const ST_TABS = [['graduation-cap', 'Student Advising', '#/v/mywings/student', 'advising'], ['chart-simple', 'Final Grades', '#/v/unf-grades'], ['rectangle-list', 'Registration', '#/v/mywings/student/registration', 'registration'],
  ['calendar-days', 'Schedule', '#/v/mywings/student/schedule', 'schedule'], ['file-invoice-dollar', 'My Bill', '#/v/mywings/student/bill', 'bill']];
// the offices the Student Advising tab lists (UNF's own list; only the first four were in the reference)
const ST_OFFICES = ['First-Year Advising Office', 'Brooks College of Health Advising', 'Coggin College of Business Advising', 'College of Arts and Sciences Advising'];

export async function render(root, { noteId, part } = {}) {
  const student = noteId === 'student';
  const bill = noteId === 'bill'; // the My Bill tile's pages, drawn by js/views/mywings-bill.js
  const own = ['banner', 'transcript', 'finaid', 'parking'].includes(noteId); // pages of their own (js/views/mywings-pages.js)
  const tab = student && ['schedule', 'registration', 'bill', 'records'].includes(part) ? part : 'advising';
  const unf = tab !== 'advising' || own ? await loadUnf() : null;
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
  const sideRow = ([k, label, left, grey, href], top) =>
    `<${tag(href)} class="mw-si${grey ? ' g' : ''}" style="top:${top}px"${href ? ` href="${href}"` : ''}><span class="mw-a mw-sic">${SIDE[`s_${k}`] || ''}</span><span style="left:${left}px">${label}</span></${tag(href)}>`;

  function html() {
    const b = d?.bill || { rows: [], total: '', note: '' };
    const c = d?.calendar || {};
    const a = d?.advisor || {};
    return `<div class="mw-stage${student ? ' is-st' : ''}" id="mw-stage"${student ? ` style="height:${ST_MIN}px"` : ''}>
    <nav class="mw-side" aria-label="myWings menu">
      ${im('logo', 'left:40px;top:8px;width:175px;height:62px', 'myWings')}
      <div class="mw-rule" style="top:72px"></div>
      ${SIDE_TOP.map((r, i) => sideRow(r, [84, 115, 148][i])).join('')}
      <div class="mw-sh" style="top:189px">My Resources</div>
      ${SIDE_RES.map((r, i) => sideRow(r, [222, 253][i])).join('')}
      <div class="mw-sh" style="top:285px">My Content</div>
      ${SIDE_CON.map(([k, l, g], i) => sideRow([k, l, 46, g], SIDE_CON_TOP[i])).join('')}
      <div class="mw-rule" style="top:853px"></div>
      ${d ? '' : `<div class="mw-need">Your details and pictures load from <b>mywings.json</b> in your private data repo (School → Edit → Sync &amp; files).<label>Or open the file here<input type="file" accept=".json,application/json" data-mw-file hidden></label></div>`}
    </nav>
    ${student ? studentHtml() : homeHtml(b, c, a)}
  </div>`;
  }

  function homeHtml(b, c, a) {
    return `
    ${im('email', 'left:475px;top:17px;width:157px;height:156px', 'Email').replace('mw-a', 'mw-a mw-pic')}
    ${im('car1', 'left:649px;top:15px;width:335px;height:160px', 'Prepare for authentication changes').replace('mw-a', 'mw-a mw-pic')}
    ${im('car2', 'left:999px;top:15px;width:335px;height:160px', 'Commencement').replace('mw-a', 'mw-a mw-pic')}
    <div class="mw-t mw-off" style="left:1349px;top:15px;width:159px;height:160px">
      <i class="mw-a" style="left:78px;top:0;width:1px;height:158px;background:#c9d3de"></i><i class="mw-a" style="left:0;top:79px;width:157px;height:1px;background:#c9d3de"></i>
      ${im('o365', 'left:14px;top:4px;width:48px;height:52px', 'Office365')}<b class="mw-a" style="left:0;top:61px;width:78px">Office365</b>
      ${im('onedrive_logo', 'left:84px;top:8px;width:70px;height:44px', 'OneDrive')}<b class="mw-a" style="left:79px;top:61px;width:78px">OneDrive</b>
      <span class="mw-a mw-svg" style="left:18px;top:84px;width:42px;height:54px">${TILE.bill_big}</span><b class="mw-a" style="left:0;top:142px;width:78px">My Bill</b>
      <span class="mw-a mw-svg" style="left:92px;top:86px;width:52px;height:50px">${TILE.alert}</span><b class="mw-a" style="left:79px;top:142px;width:78px">Alerts</b>
    </div>
    <div class="mw-t" style="left:1523px;top:15px;width:160px;height:160px">
      ${im('clip', 'left:31px;top:4px;width:100px;height:108px')}
      <div class="mw-a mw-lab" style="left:0;top:115px;width:158px;font-size:15px;line-height:21px">${d?.actions ?? 0} Actions<br>${d?.holds ?? 0} Holds</div>
    </div>

    <div class="mw-t" style="left:473px;top:190px;width:335px;height:510px">
      <div class="mw-qlh">Quicklinks</div>
      ${QL.map(([k, label, it, href], i) => `<${tag(href)} class="mw-ql" style="top:${35 + i * 51}px${i === 4 ? ';border-bottom:2px solid #7f96a1;height:52px' : ''}"${href ? ` href="${href}"` : ''}>${i === 4 ? im(k, 'left:14px;top:6px;width:36px;height:36px') : im(k, `left:10px;top:${it}px;width:44px;height:${i === 1 ? 50 : 42}px`)}<span style="top:${i === 1 ? 6 : 16}px">${label}</span>${CHEV}</${tag(href)}>`).join('')}
      <div class="mw-qlf">Set Favorites &amp; See More</div>
    </div>

    <div class="mw-t" style="left:823px;top:190px;width:335px;height:160px">
      ${im('lib_book', 'left:12px;top:7px;width:66px;height:56px')}
      <div class="mw-a" style="left:84px;top:20px;font-size:17px;line-height:14px;color:#6fd0ef">my</div>
      <div class="mw-a" style="left:82px;top:34px;font-size:21px">Library Account</div>
      ${im('lib_req', 'left:18px;top:77px;width:78px;height:56px')}${im('lib_over', 'left:132px;top:77px;width:78px;height:56px')}${im('lib_due', 'left:244px;top:77px;width:78px;height:56px')}
      <div class="mw-a mw-lab" style="left:0;top:137px;width:111px">Requests</div>
      <div class="mw-a mw-lab" style="left:111px;top:137px;width:111px">Overdue</div>
      <div class="mw-a mw-lab" style="left:222px;top:137px;width:111px">Due Soon</div>
    </div>
    <div class="mw-t" style="left:1173px;top:190px;width:160px;height:160px">${im('wtile', 'left:2px;top:3px;width:152px;height:152px', 'Academic Works')}</div>

    <a class="mw-t mw-cal" href="#/v/unf-schedule" style="left:1348px;top:215px;width:335px;height:109px">
      <div class="mw-a" style="left:15px;top:10px;font-size:15px;font-weight:600;text-decoration:underline;text-underline-offset:3px">Calendar</div>
      ${im('cal_ic', 'left:267px;top:4px;width:52px;height:42px')}
      <div class="mw-a" style="left:15px;top:34px;font-size:12px;font-weight:700;font-style:italic">${esc(c.when || '')}</div>
      <div class="mw-a" style="left:15px;top:55px;font-size:15px;font-weight:600;letter-spacing:.2px">${esc(c.title || '')}</div>
      <div class="mw-a" style="left:15px;top:80px;font-size:11px;font-weight:600">${esc(c.at || '')}</div>
    </a>

    <a class="mw-t mw-billt" href="#/v/mywings/bill" style="left:823px;top:365px;width:160px;height:160px">
      ${im('bill_ic', 'left:8px;top:8px;width:22px;height:28px')}
      <div class="mw-a" style="left:37px;top:9px;font-size:19px;font-weight:500">My Bill</div>
      <table class="mw-a mw-bill" style="left:9px;top:36px;width:142px">${b.rows.map(([l, v]) => `<tr><td>${esc(l)}</td><td>${esc(v)}</td></tr>`).join('')}</table>
      <div class="mw-a" style="left:0;top:104px;width:158px;height:1px;background:#c9d3de"></div>
      <table class="mw-a mw-bill" style="left:9px;top:108px;width:142px"><tr><td>Total:</td><td>${esc(b.total)}</td></tr></table>
      <div class="mw-a" style="left:0;top:134px;width:158px;text-align:center;font-size:12.5px;font-weight:500">${esc(b.note)}</div>
    </a>

    <div class="mw-t" style="left:823px;top:540px;width:160px;height:160px">
      ${im('polls', 'left:24px;top:5px;width:130px;height:96px')}
      <div class="mw-a mw-lab" style="left:0;top:126px;width:158px;font-size:15px">Quick Polls</div>
    </div>

    <div class="mw-t" style="left:998px;top:365px;width:335px;height:335px">
      ${im('ms_logo', 'left:10px;top:12px;width:24px;height:24px')}
      <div class="mw-a" style="left:42px;top:16px;font-size:15px;font-weight:500">Microsoft 365</div>
      <div class="mw-box" style="left:10px;top:44px;width:69px;height:66px">${im('outlook_logo', 'left:12px;top:5px;width:44px;height:38px', 'Outlook')}${d?.unread ? `<b class="mw-a mw-badge">${d.unread}</b>` : ''}<b class="mw-a mw-boxl" style="top:47px">Email</b></div>
      <div class="mw-box" style="left:10px;top:115px;width:69px;height:67px">${im('onedrive_logo', 'left:6px;top:6px;width:56px;height:35px', 'OneDrive')}<b class="mw-a mw-boxl" style="top:48px">OneDrive</b></div>
      ${(d?.mail || []).map(([f, s], i) => `<div class="mw-mail" style="top:${44 + i * 45}px"><b>&gt; ${esc(f)}</b><i>${esc(s)}</i></div>`).join('')}
      <div class="mw-a" style="left:9px;top:193px;font-size:13.5px;font-weight:500">My Recent Documents</div>
      ${(d?.docs || []).map((n, i) => `<div class="mw-doc" style="top:${217 + i * 37.5}px">${im(`doc${i + 1}`, 'left:4px;top:3px;width:26px;height:26px')}<span>${esc(n)}</span></div>`).join('')}
    </div>

    <div class="mw-t" style="left:1348px;top:365px;width:335px;height:160px">
      <div class="mw-a" style="left:9px;top:31px;font-size:15px;font-weight:500">My Advisor</div>
      ${im('nest_logo', 'left:116px;top:8px;width:100px;height:37px', 'myNest')}
      <div class="mw-a" style="left:8px;top:52px;width:236px;height:98px;background:#24394f"></div>
      ${im('adv_photo', 'left:33px;top:54px;width:68px;height:68px;border-radius:50%')}
      <div class="mw-a" style="left:52px;top:125px;font-size:11.5px;font-weight:500">${esc(a.ext || '')}</div>
      <div class="mw-a" style="left:110px;top:55px;width:134px;line-height:14px;overflow-wrap:break-word">
        <div style="font-size:13px;font-weight:700">${esc(a.name || '')}</div>
        <div style="margin-top:3px;font-size:12.5px;font-weight:600">${esc(a.title || '')}</div>
      </div>
      ${im('adv_mail', 'left:127px;top:118px;width:32px;height:28px')}${im('adv_cal', 'left:167px;top:116px;width:32px;height:32px')}
      <div class="mw-nest" style="left:247px;top:52px"></div>${im('nest_small', 'left:248px;top:55px;width:76px;height:48px')}
      <a class="mw-nest" href="#/v/unf" style="left:247px;top:104px" aria-label="Degree Works">${im('dw_apple', 'left:1px;top:3px;width:76px;height:46px')}</a>
    </div>

    <div class="mw-t" style="left:1348px;top:540px;width:335px;height:160px">
      ${im('sess_cal', 'left:31px;top:33px;width:80px;height:90px')}
      <div class="mw-a" style="left:144px;top:63px;font-size:15px;font-weight:500;line-height:17px;white-space:pre-line">${esc(d?.sessions || '')}</div>
    </div>`;
  }

  function studentHtml() {
    const a = d?.advisor || {};
    const tag2 = (href) => (href ? `a href="${href}"` : 'span');
    const row = (icon, v, what) => `<div>${ST[icon]}${v ? esc(v) : `<span class="tbd">${what} (not set yet)</span>`}</div>`;
    return `
    <div class="st">
      <div class="st-crumb"><a href="#/v/mywings">Home</a><i>/</i>Student</div>
      <div class="st-row">
        <nav class="st-sub" aria-label="Student">${ST_SUB.map(([k, t, href], i) => {
          const on = tab === 'records' ? i === 1 : i === 0;
          return `<${href ? `a href="${href}"` : 'span'} class="st-si${on ? ' on' : ''}"${on ? ' aria-current="page"' : ''}>${ST[k]}${t}</${href ? 'a' : 'span'}>`;
        }).join('')}</nav>
        <main class="st-main">${tab === 'records' ? `<div class="st-body mwr-body">${recordsHtml()}</div>` : `
          <div class="st-head">Student Resources</div>
          <div class="st-tiles">${ST_TILES.map(([k, t, href]) => `<${href ? `a href="${href}"` : 'span'} class="st-tile">${ST[k]}<b${t.includes('<br>') ? '' : ' class="one"'}>${t}</b></${href ? 'a' : 'span'}>`).join('')}</div>
          <nav class="st-tabs">${ST_TABS.map(([k, t, href, id]) => `<${tag2(href)} class="st-tab${id === tab ? ' on' : ''}"${id === tab ? ' aria-current="page"' : ''}>${ST[k]}${t}</${href ? 'a' : 'span'}>`).join('')}</nav>
          ${tab === 'schedule' ? '<section class="st-body st-sch" id="st-sch"></section>' : tab === 'registration' ? registrationHtml(d, unf) : tab === 'bill' ? billTabHtml(d, unf) : `<section class="st-body">
            <div class="st-adv">${d?.img?.adv_photo ? `<img src="${d.img.adv_photo}" alt="">` : '<i class="ph"></i>'}<div>${esc(a.name || '')}<br>${esc(a.title || '')}</div></div>
            <div class="st-box">${row('location-dot', a.office, 'Office')}${row('phone', a.phone, 'Phone')}${row('envelope', a.email, 'Email')}</div>
            <div class="st-btns"><span class="c">Schedule Advising Appointment</span><span class="c">My Upcoming Appointments</span><a class="g" href="#/v/unf">My Degree Evaluation</a></div>
            <div class="st-h">Advising</div>
            <div class="st-list">${ST_OFFICES.map((o) => `<div>${o}</div>`).join('')}</div>
          </section>`}`}
        </main>
      </div>
    </div>`;
  }

  const draw = () => {
    if (bill) return renderBill(root, { d, page: part === 'account' ? 'account' : 'overview' });
    if (own) return renderPage(root, { d, unf, page: noteId, part });
    root.innerHTML = `<div class="mw${student ? ' is-scroll' : ''}" id="mw">${html()}${student ? '<div class="mw-sizer" id="mw-sizer"></div>' : ''}</div>`;
    const stage = root.querySelector('#mw-stage');
    const sizer = root.querySelector('#mw-sizer');
    // the Schedule tab: the week from the School data, in the real tab's look
    const sch = root.querySelector('#st-sch');
    if (sch) renderMyWingsSchedule(sch, { data: unf });
    // home: the whole page fits the window; Student: fit the width and scroll down, like the real page. Its height follows the
    // tab's content (offsetTop/offsetHeight are layout sizes, before the scale).
    const body = root.querySelector('.st-body');
    const fit = () => {
      const w = (root.querySelector('#mw')?.clientWidth || window.innerWidth || 1920) / 1920;
      const s = student ? w : Math.min((window.innerWidth || 1920) / 1920, (window.innerHeight || 941) / 941);
      stage.style.transform = `scale(${s})`;
      // home: a window taller or wider than 1920×941 (fullscreen 1080p) gets more page, not a flat strip
      if (!student) {
        stage.style.width = `${Math.max(1920, Math.ceil((window.innerWidth || 1920) / s))}px`;
        stage.style.height = `${Math.max(941, Math.ceil((window.innerHeight || 941) / s))}px`;
      }
      if (body && sizer) {
        const h = Math.max(ST_MIN, body.offsetTop + body.offsetHeight + ST_END);
        stage.style.height = `${h}px`;
        sizer.style.height = `${Math.ceil(h * s)}px`;
      }
    };
    fit();
    if (body && window.ResizeObserver) { ro?.disconnect(); ro = new ResizeObserver(() => fit()); ro.observe(body); } // term switch, sort
    root.querySelector('[data-mw-file]')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try { d = await keepMyWings(JSON.parse(await f.text())); draw(); } catch (err) { toast(err.message); }
    });
    return fit;
  };
  let ro = null;
  let fit = draw();
  const onResize = () => fit();
  window.addEventListener('resize', onResize);

  // Newer copy from the private repo, when School sync is set up.
  pullMyWings().then((r) => { if (r && JSON.stringify(r) !== JSON.stringify(d) && root.querySelector('#mw')) { d = r; fit = draw(); } }).catch(() => {});

  return () => { window.removeEventListener('resize', onResize); ro?.disconnect(); };
}
