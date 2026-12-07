'use strict';

const settingsViews = new Map();

async function openSettings() {
  if (!state) return;
  if (routeFor(activeTab()?.url)?.[0] !== 'settings') {
    await closeOverlay();
    const existing = state.tabs.find(tab => tab.spaceId === state.activeSpaceId && routeFor(tab.url)?.[0] === 'settings');
    await send(existing ? 'activateTab' : 'newTab', existing ? { id: existing.id } : { url: 'orbit://settings' });
    return;
  }
  const epoch = await openOverlay('settings');
  if (epoch !== overlayEpoch || overlayKind !== 'settings') return;
  const settingsTabId = state.activeTabId;
  const remembered = settingsViews.get(settingsTabId) || { selected: 'profile', query: '', scroll: 0 };
  const { root, body } = dialog('설정', null, 'settings-hub');
  const close = button('icon-button settings-close', '설정 닫기', 'close', async () => {
    await closeOverlay();
    await send('closeTab', { id: settingsTabId });
  });
  root.append(close);
  root.closest('.internal-page')?.classList.add('settings-page');
  const rail = el('nav', 'settings-rail');
  rail.setAttribute('aria-label', '설정 카테고리');
  const content = el('div', 'settings-workspace');
  const search = el('input', 'settings-search');
  search.type = 'search';
  search.placeholder = '설정 검색';
  search.setAttribute('aria-label', '설정 검색');
  const results = el('div', 'settings-results');
  const empty = el('p', 'empty-state', '찾는 설정이 없습니다.');
  empty.hidden = true;
  const searchBar = el('div', 'settings-search-bar');
  searchBar.append(icon('search'), search);
  content.append(searchBar, results, empty);
  body.append(rail, content);
  const categories = [];
  let selected = remembered.selected;
  search.value = remembered.query;
  const advanced = el('details', 'settings-advanced');
  const advancedHeading = el('summary', 'settings-category-button');
  advancedHeading.append(icon('settings'), el('span', '', '고급'), icon('chevronDown'));
  advanced.append(advancedHeading);
  const advancedIds = new Set(['passwords', 'search', 'defaults', 'downloads', 'reset', 'about']);
  const remember = () => settingsViews.set(settingsTabId, { selected, query: search.value, scroll: content.scrollTop });
  content.addEventListener('scroll', remember, { passive: true });

  function reveal(resetScroll = true) {
    const terms = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    let count = 0;
    for (const group of categories) {
      group.page.hidden = terms.length ? !terms.every(term => group.page.textContent.toLocaleLowerCase().includes(term))
        : selected !== group.id;
      group.control.setAttribute('aria-current', selected === group.id && !terms.length ? 'page' : 'false');
      if (!group.page.hidden) count++;
    }
    empty.hidden = count > 0;
    if (advancedIds.has(selected) && !terms.length) advanced.open = true;
    advancedHeading.classList.toggle('has-selection', advancedIds.has(selected) && !terms.length);
    if (resetScroll) content.scrollTop = 0;
    remember();
  }
  search.addEventListener('input', reveal);

  function category(id, title, glyph) {
    const page = el('section', 'settings-category');
    page.append(el('h3', '', title));
    page.setAttribute('aria-label', title);
    const control = button('settings-category-button', title, glyph, () => {
      selected = id;
      search.value = '';
      reveal();
    });
    control.append(el('span', '', title));
    (advancedIds.has(id) ? advanced : rail).append(control);
    results.append(page);
    categories.push({ id, page, control });
    return page;
  }
  function row(parent, label, description, control) {
    const item = el('div', 'settings-item');
    const text = el('div', 'settings-item-copy');
    text.append(el('strong', '', label));
    if (description) text.append(el('p', '', description));
    item.append(text);
    if (control) item.append(control);
    parent.append(item);
    return item;
  }
  function action(label, run, glyph = 'chevronRight') {
    const control = button('settings-action', label, glyph, run);
    control.append(el('span', '', label));
    return control;
  }
  function switchRow(parent, label, description, initial, run, disabled = false) {
    const control = button('toggle', label, null, async () => {
      control.disabled = true;
      try {
        const next = await run(control.getAttribute('aria-checked') !== 'true');
        if (typeof next === 'boolean') control.setAttribute('aria-checked', String(next));
      } finally { control.disabled = disabled; }
    });
    control.setAttribute('role', 'switch');
    control.setAttribute('aria-checked', String(initial));
    control.disabled = disabled;
    row(parent, label, description, control);
  }
  function appearanceSelect(parent, key, label, options) {
    const input = el('select', 'appearance-select');
    input.setAttribute('aria-label', label);
    for (const [value, text] of options) {
      const option = el('option', '', text);
      option.value = value;
      input.append(option);
    }
    input.value = state.appearance[key] || options[0][0];
    input.addEventListener('change', async () => {
      const next = await send('appearance', { [key]: input.value });
      input.value = (next || state).appearance[key];
    });
    row(parent, label, null, input);
  }
  const profile = category('profile', '프로필과 스페이스', 'spaces');
  const profileSummary = el('div', 'settings-profile');
  const mark = el('span', 'space-glyph');
  paintSpace(mark, currentSpace());
  const profileText = el('div');
  profileText.append(el('strong', '', currentSpace()?.name || '개인'), el('p', '', '이 기기의 Yuwol 프로필'));
  profileSummary.append(mark, profileText);
  profile.append(profileSummary);
  row(profile, '스페이스', '스페이스마다 탭과 사이트 로그인을 나눠 관리합니다.', action('스페이스 관리', openSpaces));
  row(profile, '내 Yuwol 카드', '이름과 소개를 바꾸고 카드 이미지로 저장합니다.', action('카드 편집', openProfileCard));
  row(profile, '다른 브라우저에서 가져오기', 'HTML 북마크 또는 Chromium 북마크 파일을 가져옵니다.',
    action('북마크 가져오기', () => send('importBookmarks'), 'import'));

  const apps = category('apps', '웹 앱', 'globe');
  apps.append(el('p', 'settings-intro', '자주 쓰는 앱을 스페이스에 고정하세요. 앱의 로그인은 해당 사이트에서 진행합니다.'));
  const appFilter = el('input', 'settings-app-filter');
  appFilter.type = 'search';
  appFilter.placeholder = '앱 이름으로 검색';
  appFilter.setAttribute('aria-label', '앱 이름으로 검색');
  apps.append(appFilter);
  const catalog = [
    ['Gmail', 'https://mail.google.com/'], ['Google Calendar', 'https://calendar.google.com/'],
    ['Google Drive', 'https://drive.google.com/'], ['GitHub', 'https://github.com/'],
    ['Figma', 'https://www.figma.com/'], ['Notion', 'https://www.notion.so/'],
    ['Linear', 'https://linear.app/'], ['Slack', 'https://app.slack.com/'],
    ['Discord', 'https://discord.com/app'], ['Canva', 'https://www.canva.com/'],
    ['Outlook', 'https://outlook.live.com/'], ['Todoist', 'https://app.todoist.com/'],
  ];
  function appGroup(label, name) {
    const group = el('section', 'settings-app-group');
    group.dataset.appGroup = name;
    group.setAttribute('aria-label', label);
    const heading = el('h4', 'settings-app-group-heading', label);
    const count = el('span', 'settings-app-count');
    heading.append(count);
    const list = el('div', 'settings-app-list');
    const empty = el('p', 'settings-app-empty', name === 'pinned' ? '고정한 앱이 없습니다. 아래 목록에서 추가하세요.' : '모든 앱을 고정했습니다.');
    group.append(heading, list, empty);
    apps.append(group);
    return { list, empty, count };
  }
  const pinnedApps = appGroup('고정한 앱', 'pinned');
  const allApps = appGroup('모든 앱', 'all');
  const noApps = el('p', 'settings-app-empty', '검색한 앱이 없습니다. 다른 이름을 입력해 보세요.');
  noApps.hidden = true;
  apps.append(noApps);
  const sameOrigin = (tab, url) => { try { return new URL(tab.url).origin === new URL(url).origin; } catch { return false; } };
  const findApp = (snapshot, url) => snapshot.tabs.filter(tab => tab.spaceId === snapshot.activeSpaceId && sameOrigin(tab, url))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))[0];
  const appRows = new Map();
  let activeAppMenu = null;
  function dismissAppMenu(restoreFocus = false) {
    if (!activeAppMenu) return;
    const { menu, trigger } = activeAppMenu;
    activeAppMenu = null;
    if (menu.matches(':popover-open')) menu.hidePopover();
    menu.remove();
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true });
  }
  async function openWebApp(url, forceNew = false) {
    const latest = await bridge.getState();
    const existing = !forceNew && findApp(latest, url);
    await closeOverlay();
    await send(existing ? 'activateTab' : 'newTab', existing ? { id: existing.id } : { url });
  }
  async function toggleAppPin(url) {
    const latest = await bridge.getState();
    const existing = findApp(latest, url);
    if (existing) await send('pinTab', { id: existing.id });
    else {
      if (latest.activeTabId !== settingsTabId) return;
      const known = new Set(latest.tabs.map(tab => tab.id));
      const next = await send('openContextTab', { id: settingsTabId, url, background: true });
      const added = next?.tabs.find(tab => !known.has(tab.id) && tab.spaceId === latest.activeSpaceId && sameOrigin(tab, url));
      if (added) await send('pinTab', { id: added.id });
    }
    refreshApps();
  }
  function showAppMenu(url, name, trigger) {
    dismissAppMenu();
    const menu = el('div', 'settings-app-menu');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', name + ' 관리');
    menu.setAttribute('popover', 'auto');
    const existing = findApp(state, url);
    const entries = [
      [existing?.pinned ? '고정 해제' : '스페이스에 고정', 'pin', () => toggleAppPin(url)],
      ['새 탭에서 열기', 'plus', () => openWebApp(url, true)],
      ['주소 복사', 'copy', async () => { await navigator.clipboard.writeText(url); showToast('앱 주소를 복사했습니다.'); }],
    ];
    for (const [label, glyph, run] of entries) {
      const item = button('settings-app-menu-item', label, glyph, async () => {
        dismissAppMenu(true);
        try { await run(); } catch { showToast('작업을 완료하지 못했습니다. 다시 시도해 주세요.'); }
      });
      item.setAttribute('role', 'menuitem');
      item.append(el('span', '', label));
      menu.append(item);
    }
    root.append(menu);
    activeAppMenu = { menu, trigger };
    trigger.setAttribute('aria-expanded', 'true');
    menu.addEventListener('toggle', event => {
      if (event.newState === 'closed' && activeAppMenu?.menu === menu) dismissAppMenu();
    });
    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismissAppMenu(true); return; }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      const choices = [...menu.querySelectorAll('[role="menuitem"]')];
      const index = choices.indexOf(document.activeElement);
      choices[event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length]?.focus();
    });
    menu.showPopover();
    const anchor = trigger.getBoundingClientRect();
    const size = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(innerWidth - size.width - 8, anchor.right - size.width)) + 'px';
    menu.style.top = Math.max(8, Math.min(innerHeight - size.height - 8, anchor.bottom + 5)) + 'px';
    menu.querySelector('button')?.focus({ preventScroll: true });
  }
  for (const [name, url] of catalog) {
    const controls = el('div', 'settings-app-actions');
    const open = action('열기', () => openWebApp(url), 'external');
    const pin = action('추가', async () => {
      if (pin.disabled) return;
      pin.disabled = true;
      try { await toggleAppPin(url); } finally { pin.disabled = false; }
    }, 'plus');
    const more = button('icon-button settings-app-more', name + ' 관리', 'more', () => showAppMenu(url, name, more));
    more.setAttribute('aria-haspopup', 'menu');
    more.setAttribute('aria-expanded', 'false');
    controls.append(open, pin, more);
    const item = row(allApps.list, name, new URL(url).hostname, controls);
    item.classList.add('settings-app');
    item.dataset.appName = name;
    item.prepend(favicon({ url, title: name }));
    appRows.set(url, { item, pin, name });
  }
  function refreshApps() {
    if (!root.isConnected || state.activeTabId !== settingsTabId) { dismissAppMenu(); return; }
    const scroll = content.scrollTop;
    const focused = document.activeElement;
    const query = appFilter.value.trim().toLocaleLowerCase();
    let pinnedCount = 0, allCount = 0;
    for (const [url, entry] of appRows) {
      const existing = findApp(state, url);
      const pinned = existing?.pinned === true;
      const destination = pinned ? pinnedApps.list : allApps.list;
      if (entry.item.parentNode !== destination) destination.append(entry.item);
      entry.item.hidden = query !== '' && !(entry.name + ' ' + new URL(url).hostname).toLocaleLowerCase().includes(query);
      if (!entry.item.hidden) pinned ? pinnedCount++ : allCount++;
      const text = pinned ? '고정됨' : '추가';
      entry.pin.querySelector('span').textContent = text;
      entry.pin.setAttribute('aria-label', text);
      entry.pin.setAttribute('aria-pressed', String(pinned));
      const glyph = pinned ? 'check' : 'plus';
      if (entry.pin.dataset.appGlyph !== glyph) {
        entry.pin.querySelector('svg')?.replaceWith(icon(glyph));
        entry.pin.dataset.appGlyph = glyph;
      }
    }
    for (const group of [pinnedApps, allApps]) {
      const ordered = [...appRows.values()].map(entry => entry.item).filter(item => item.parentNode === group.list);
      let cursor = group.list.firstElementChild;
      for (const item of ordered) {
        if (cursor !== item) group.list.insertBefore(item, cursor);
        cursor = item.nextElementSibling;
      }
    }
    pinnedApps.count.textContent = String(pinnedCount);
    allApps.count.textContent = String(allCount);
    pinnedApps.empty.hidden = pinnedCount > 0 || !!query;
    allApps.empty.hidden = allCount > 0 || !!query;
    noApps.hidden = pinnedCount + allCount > 0;
    content.scrollTop = scroll;
    if (focused?.isConnected && root.contains(focused) && document.activeElement !== focused) focused.focus({ preventScroll: true });
  }
  appFilter.addEventListener('input', () => { dismissAppMenu(); refreshApps(); });
  globalThis.refreshSettingsApps = refreshApps;
  refreshApps();

  const passwords = category('passwords', '비밀번호와 자동완성', 'key');
  row(passwords, '비밀번호 관리자', '현재 기기의 Windows 암호화로 저장하고 스페이스별로 관리합니다.',
    action('비밀번호 관리자 열기', openPasswords));
  row(passwords, '저장한 로그인 사용', '사이트 주소가 일치하는 로그인만 자동 입력하며 로그인 버튼은 직접 누릅니다.');

  const privacy = category('privacy', '개인정보와 보안', 'lock');
  row(privacy, '사이트 데이터', '현재 스페이스의 쿠키와 캐시를 삭제하면 해당 사이트에서 로그아웃됩니다.',
    action('사이트 데이터 삭제', () => send('clearSiteData'), 'trash'));
  row(privacy, '방문 기록', '저장한 검색어와 방문 사이트를 확인하거나 삭제합니다.', action('기록 관리', openHistory, 'clock'));
  row(privacy, '시크릿 모드', '일반 창과 분리된 사이트 저장소로 탐색합니다.', action('새 시크릿 창', () => send('newIncognitoWindow'), 'incognito'));

  const appearance = category('appearance', '모양과 시작 페이지', 'sparkles');
  appearanceSelect(appearance, 'theme', '테마', [['space', '스페이스 색상'], ['system', '시스템 설정'], ['light', '밝게'], ['dark', '어둡게']]);
  appearanceSelect(appearance, 'tabPosition', '탭 배치', [['top', '상단 탭'], ['side', '세로 탭']]);
  appearanceSelect(appearance, 'sidebar', '세로 탭 위치', [['left', '왼쪽'], ['right', '오른쪽']]);
  appearanceSelect(appearance, 'startLayout', '시작 화면', [['focus', '집중 화면'], ['seoul', '서울 사진과 시계']]);
  appearanceSelect(appearance, 'density', '화면 간격', [['comfortable', '여유 있게'], ['compact', '촘촘하게']]);
  row(appearance, '세부 꾸미기', '강조색, 모서리, 배경, 도구 모음과 위젯을 설정합니다.', action('전체 꾸미기 열기', openAppearance));

  const searchSettings = category('search', '검색과 주소창', 'search');
  for (const [key, label, description] of [
    ['autocomplete', '주소창 자동완성', '현재 스페이스의 방문 사이트, 최근 검색과 즐겨찾기를 추천합니다.'],
    ['saveHistory', '검색·방문 기록 저장', '이 기기에 기록을 최대 500개까지 보관합니다.'],
    ['onlineSuggestions', 'Google 추천 검색어', '주소창에 입력하는 검색어를 Google에 전송해 추천을 받습니다.'],
  ]) switchRow(searchSettings, label, description, state.searchPreferences[key],
    async enabled => (await send('searchPreferences', { [key]: enabled }))?.searchPreferences[key], state.incognito);

  const defaults = category('defaults', '기본 브라우저', 'globe');
  const defaultAction = action('Windows 기본 앱 설정', () => send('defaultBrowserSettings'));
  defaultAction.disabled = !state.packaged;
  row(defaults, 'Yuwol로 웹 링크 열기', state.packaged ? 'Windows 기본 앱에서 Yuwol을 선택합니다.' : 'Yuwol 설치 버전에서 기본 브라우저를 선택할 수 있습니다.', defaultAction);

  const media = category('media', '미디어와 탐색', 'pip');
  switchRow(media, 'YouTube 자동 미니 플레이어', '다른 탭이나 앱으로 이동할 때 떠 있는 창에서 영상을 이어 봅니다.',
    state.autoPip !== false, async enabled => (await send('autoPip', { enabled }))?.autoPip);
  switchRow(media, '새 탭에서 주소창 바로 열기', 'Ctrl + T로 새 탭을 열 때 주소와 검색창을 표시합니다.',
    state.appearance.focusNewTab, async enabled => (await send('appearance', { focusNewTab: enabled }))?.appearance.focusNewTab);
  row(media, '탭과 그룹', '고정한 탭과 그룹, 최근 닫은 탭을 정리합니다.', action('탭 라이브러리 열기', openTabLibrary));

  const shortcuts = category('shortcuts', '키보드 단축키', 'keyboard');
  for (const [label, keys] of [['새 탭', 'Ctrl + T'], ['새 창', 'Ctrl + N'], ['새 시크릿 창', 'Ctrl + Shift + N'],
    ['주소와 검색', 'Ctrl + L'], ['탭 검색', 'Ctrl + Shift + A'], ['분할 화면', 'Ctrl + Shift + D'],
    ['사이드바 펼치기·접기', 'Ctrl + B'], ['페이지에서 찾기', 'Ctrl + F'], ['설정', 'Ctrl + ,']]) {
    row(shortcuts, label, null, el('kbd', 'settings-shortcut', keys));
  }

  const downloads = category('downloads', '다운로드', 'download');
  row(downloads, '다운로드 목록', '파일의 다운로드 상태를 확인하고 저장한 폴더를 엽니다.', action('다운로드 열기', openDownloads));
  const extensions = category('extensions', '확장 프로그램', 'extension');
  row(extensions, '설치한 확장 프로그램', '현재 스페이스의 확장 프로그램을 확인하거나 압축을 푼 확장을 추가합니다.',
    action('확장 프로그램 관리', openExtensions));
  const reset = category('reset', '설정 초기화', 'reload');
  row(reset, '꾸미기 초기화', '테마와 탭 배치, 시작 화면을 기본 설정으로 되돌립니다.',
    action('꾸미기 초기화', async () => {
      const next = await send('resetAppearance');
      if (next) openSettings();
    }));
  const about = category('about', 'Yuwol 정보', 'info');
  row(about, 'Yuwol ' + state.version, 'Chromium ' + state.engine.chromium + ' · 개인 제작 悠月 · 유월 · Yuwol',
    action('앱 정보', openAppInfo));
  row(about, '업데이트', '새 설치 파일을 실행해 수동으로 업데이트합니다.', action('업데이트 안내', () => send('checkUpdates'), 'update'));
  rail.append(advanced);
  reveal(false);
  content.scrollTop = remembered.scroll;
}
