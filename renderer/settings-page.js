'use strict';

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
  const { root, body } = dialog('설정', null, 'settings-hub');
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
  content.append(search, results, empty);
  body.append(rail, content);
  const categories = [];
  let selected = 'profile';

  function reveal() {
    const terms = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    let count = 0;
    for (const group of categories) {
      group.page.hidden = terms.length ? !terms.every(term => group.page.textContent.toLocaleLowerCase().includes(term))
        : selected !== group.id;
      group.control.setAttribute('aria-current', selected === group.id && !terms.length ? 'page' : 'false');
      if (!group.page.hidden) count++;
    }
    empty.hidden = count > 0;
    content.scrollTop = 0;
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
    rail.append(control);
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
  profileText.append(el('strong', '', currentSpace()?.name || '개인'), el('p', '', '이 기기의 Orbit 프로필'));
  profileSummary.append(mark, profileText);
  profile.append(profileSummary);
  row(profile, '스페이스', '스페이스마다 탭과 사이트 로그인을 나눠 관리합니다.', action('스페이스 관리', openSpaces));
  row(profile, '내 Orbit 카드', '이름과 소개를 바꾸고 카드 이미지로 저장합니다.', action('카드 편집', openProfileCard));
  row(profile, '다른 브라우저에서 가져오기', 'HTML 북마크 또는 Chromium 북마크 파일을 가져옵니다.',
    action('북마크 가져오기', () => send('importBookmarks'), 'import'));

  const apps = category('apps', '웹 앱', 'globe');
  apps.append(el('p', 'settings-intro', '자주 쓰는 웹 앱을 현재 스페이스에서 열고 탭으로 고정하세요. 로그인은 각 사이트에서 진행하며, 계정이나 문서에 대한 별도 API 연결은 사용하지 않습니다.'));
  const catalog = [
    ['Gmail', 'https://mail.google.com/'], ['Google Calendar', 'https://calendar.google.com/'],
    ['Google Drive', 'https://drive.google.com/'], ['GitHub', 'https://github.com/'],
    ['Figma', 'https://www.figma.com/'], ['Notion', 'https://www.notion.so/'],
    ['Linear', 'https://linear.app/'], ['Slack', 'https://app.slack.com/'],
    ['Discord', 'https://discord.com/app'], ['Canva', 'https://www.canva.com/'],
    ['Outlook', 'https://outlook.live.com/'], ['Todoist', 'https://app.todoist.com/'],
  ];
  const sameOrigin = (tab, url) => { try { return new URL(tab.url).origin === new URL(url).origin; } catch { return false; } };
  for (const [name, url] of catalog) {
    const existing = state.tabs.find(tab => tab.spaceId === state.activeSpaceId && sameOrigin(tab, url));
    const controls = el('div', 'settings-app-actions');
    controls.append(action(existing ? '열린 탭 보기' : '열기', async () => {
      await closeOverlay();
      await send(existing ? 'activateTab' : 'newTab', existing ? { id: existing.id } : { url });
    }, 'globe'));
    const pin = action(existing?.pinned ? '고정 해제' : '고정', async () => {
      if (existing) {
        const next = await send('pinTab', { id: existing.id });
        const pinned = next?.tabs.find(tab => tab.id === existing.id)?.pinned;
        pin.querySelector('span').textContent = pinned ? '고정 해제' : '고정';
        pin.setAttribute('aria-label', pinned ? '고정 해제' : '고정');
      } else {
        await closeOverlay();
        const next = await send('newTab', { url });
        if (next?.activeTabId) await send('pinTab', { id: next.activeTabId });
      }
    }, 'pin');
    controls.append(pin);
    const item = row(apps, name, new URL(url).hostname, controls);
    item.classList.add('settings-app');
    item.prepend(favicon({ url, title: name }));
  }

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
  row(defaults, 'Orbit으로 웹 링크 열기', state.packaged ? 'Windows 기본 앱에서 Orbit을 선택합니다.' : 'Orbit 설치 버전에서 기본 브라우저를 선택할 수 있습니다.', defaultAction);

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
  const about = category('about', 'Orbit 정보', 'info');
  row(about, 'Orbit ' + state.version, 'Chromium ' + state.engine.chromium + ' · 개인 제작 悠月 · 유월 · Yuwol',
    action('앱 정보', openAppInfo));
  row(about, '업데이트', '새 설치 파일을 실행해 수동으로 업데이트합니다.', action('업데이트 안내', () => send('checkUpdates'), 'update'));
  reveal();
}
