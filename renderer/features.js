'use strict';

function menuRow(label, symbol, handler, shortcut, action) {
  const row=button('menu-row',label,null,handler);row.setAttribute('role','menuitem');
  if(action)row.dataset.action=action;
  row.append(icon(symbol),el('span','menu-row-label',label));
  if(shortcut)row.append(el('kbd','',shortcut));
  return row;
}
async function openAppMenu(event){
  const fromToolbar=event?.currentTarget===$('moreButton');
  if(!state)return;const epoch=await openOverlay('menu');if(epoch!==overlayEpoch||overlayKind!=='menu')return;
  const menu=el('section',fromToolbar?'app-menu app-menu-right':'app-menu');menu.setAttribute('role','menu');menu.setAttribute('aria-label','Yuwol 메뉴');
  const heading=el('div','app-menu-brand');heading.append(el('span','orbit-mark'),el('strong','','Yuwol'),el('span','version-pill',state.incognito?'시크릿':state.version));
  menu.append(heading);
  const direct=(name,payload={})=>async()=>{await closeOverlay();await send(name,payload);};
  const viewItems=[
    ['분할 화면','split',direct('split'),'Ctrl Shift D','split'],
    ['미니 플레이어','pip',direct('pip'),'','pip'],
    ['PDF로 저장','save',direct('savePDF'),'Ctrl Shift P','pdf'],
    ['파일 열기','folder',direct('openLocalDocument'),'','open-file'],
    ['사이드바 '+(state.sidebarCollapsed?'펼치기':'접기'),'sidebar',direct('toggleSidebar'),'Ctrl B','sidebar'],
    ['꾸미기','sparkles',openAppearance,'','appearance'],
    ['개발자 도구','code',direct('devTools'),'F12','developer'],
    ['스페이스','spaces',openSpaces,'','spaces'],
    ['탭 검색','search',openTabSearch,'Ctrl Shift A','tab-search'],
  ];
  const helpItems=[
    ['도움말과 단축키','help',openHelp,'','help'],
    ['내 Yuwol 카드','card',openProfileCard,'','card'],
    ['비밀번호 관리자','lock',openPasswords,'','passwords'],
  ];
  const bookmarkItems=[
    ['현재 탭 즐겨찾기 추가·제거','star',direct('favoriteTab',{id:state.activeTabId}),'Ctrl D','favorite-tab'],
    ['즐겨찾기 관리','star',openFavorites,'','favorites'],
    ['탭과 폴더','tabs',openTabLibrary,'','tabs'],
    ['닫은 탭 보관함','archive',openArchives,'','archives'],
  ];
  const items=[
    ['업데이트 확인','update',direct('checkUpdates'),'','updates'],
    ['다른 브라우저에서 가져오기','import',direct('importBookmarks'),'','import'],
    null,
    ['새 탭','plus',async()=>{await closeOverlay();await newTab();},'Ctrl T','new-tab'],
    ['새 창','newWindow',direct('newWindow'),'Ctrl N','new-window'],
    ['새 시크릿 창','incognito',direct('newIncognitoWindow'),'Ctrl Shift N','incognito'],
    null,
    ['검색·방문 기록','clock',openHistory,'','history'],
    ['다운로드','download',openDownloads,'Ctrl J','downloads'],
    ['즐겨찾기와 탭','star',()=>draw(bookmarkItems,'즐겨찾기와 탭','bookmarks-menu'),'›','bookmarks-menu'],
    ['보기','sidebar',()=>draw(viewItems,'보기','view-menu'),'›','view-menu'],
    null,
    ['확장 프로그램','extension',openExtensions,'›','extensions'],
    ['도움말과 도구','help',()=>draw(helpItems,'도움말과 도구','help-menu'),'›','help-menu'],
    ['설정','settings',openSettings,'Ctrl ,','settings'],
    null,
    ['페이지에서 찾기','search',async()=>{await closeOverlay();openFind();},'Ctrl F','find'],
    ['인쇄','print',direct('print'),'Ctrl P','print'],
    ['창 닫기','close',direct('closeWindow'),'Alt F4','close']
  ];
  const list=el('div','app-menu-list');menu.append(list);
  let parentAction='';
  function draw(entries,title,parent=''){
    const returnTo=parentAction;parentAction=parent;
    list.replaceChildren();
    if(title){list.append(menuRow('메인 메뉴','back',()=>draw(items),'','menu-back'),el('div','menu-section-title',title));}
    for(const item of entries){
      const row=item?menuRow(...item):el('div','menu-divider');
      if(item?.[4]?.endsWith('-menu'))row.setAttribute('aria-haspopup','menu');
      if(!item)row.setAttribute('role','separator');list.append(row);
    }
    list.scrollTop=0;
    (returnTo&&!title?list.querySelector('[data-action="'+returnTo+'"]'):null)?.focus();
    if(!list.contains(document.activeElement))list.querySelector('[role="menuitem"]')?.focus();
    if(!motionQuery.matches&&menu.isConnected)list.animate([{opacity:0,transform:'translateX(4px)'},{opacity:1,transform:'none'}],{duration:140,easing:motionEase});
  }
  draw(items);
  const footer=el('div','menu-zoom');footer.append(el('span','','페이지 크기'));
  footer.append(button('icon-button','페이지 축소','zoomOut',()=>send('zoom',{delta:-.1})));
  const reset=button('zoom-reset','페이지 크기 초기화',null,()=>send('zoom',{reset:true}));reset.id='menuZoomReset';reset.textContent=Math.round((state.zoomFactor||1)*100)+'%';
  footer.append(reset,button('icon-button','페이지 확대','zoomIn',()=>send('zoom',{delta:.1})));menu.append(footer);
  $('overlay').append(menu);
  menu.addEventListener('keydown',event=>{
    if(event.key==='ArrowRight'&&document.activeElement?.getAttribute('aria-haspopup')==='menu'){event.preventDefault();document.activeElement.click();return;}
    if(event.key==='ArrowLeft'&&list.querySelector('[data-action="menu-back"]')){event.preventDefault();draw(items);return;}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;event.preventDefault();
    const controls=[...menu.querySelectorAll('[role="menuitem"]')];
    let index=controls.indexOf(document.activeElement);index=event.key==='Home'?0:event.key==='End'?controls.length-1:(index+(event.key==='ArrowDown'?1:-1)+controls.length)%controls.length;controls[index]?.focus();
  });menu.querySelector('[role="menuitem"]')?.focus();
}

function renderFeatureUI(){
  $('app').classList.toggle('incognito-mode',!!state.incognito);
  const tab=activeTab(),favorite=(state.favorites||[]).some(item=>item.url===tab?.url);
  document.title=state.incognito?'Yuwol — 시크릿':isHome(tab)?'Yuwol':(tab.title||siteName(tab.url))+' — Yuwol';
  $('favoriteButton').disabled=isHome(tab);$('favoriteButton').classList.toggle('active',favorite);
  $('favoriteButton').setAttribute('aria-label',favorite?'즐겨찾기에서 제거':'즐겨찾기에 추가');
  replaceIcon($('favoriteButton'),'star');$('favoriteButton').setAttribute('aria-pressed',String(favorite));
  if($('menuZoomReset'))$('menuZoomReset').textContent=Math.round((state.zoomFactor||1)*100)+'%';
  if($('findCount'))$('findCount').textContent=(state.findResult?.activeMatchOrdinal||0)+'/'+(state.findResult?.matches||0);
  if(overlayKind==='archives')updateArchives();
  if(overlayKind==='extensions')updateExtensions();
  globalThis.refreshSettingsApps?.();
}
function renderFavorites(){
  const favorites=state.favorites||[];$('favoritesSection').hidden=!favorites.length;
  reconcile($('favoritesGrid'),favorites,item=>item.id,item=>{
    const n=button('favorite-tile',item.title,null,()=>send('openFavorite',{id:item.id}));
    n.dataset.favoriteId=item.id;attachContextMenu(n,'favorite',item.id);return n;
  },(n,item)=>{
    n.title=item.title||siteName(item.url);n.setAttribute('aria-label',n.title);
    const key=item.url+'|'+(item.faviconURL||'');if(n.dataset.visual!==key){n.replaceChildren(favicon(item));n.dataset.visual=key;}
  },true);
}
function renderFolders(tabs,makeTabNode,updateTabNode){
  const folders=(state.folders||[]).filter(folder=>folder.spaceId===state.activeSpaceId);
  reconcile($('folderList'),folders,folder=>folder.id,folder=>{
    const group=el('section','tab-folder');group.dataset.folderId=folder.id;
    const head=button('folder-heading',folder.name,null,()=>send('toggleFolder',{id:folder.id}));
    const arrow=el('span','folder-chevron'),name=el('span','folder-name'),count=el('span','folder-count');
    head.append(arrow,icon('folder'),name,count);attachContextMenu(head,'folder',folder.id);
    const list=el('div','folder-tabs');group.append(head,list);group._parts={head,arrow,name,count,list};
    for(const type of ['dragenter','dragover'])head.addEventListener(type,event=>{if(event.dataTransfer?.types.includes('application/x-orbit-tab')){event.preventDefault();head.classList.add('drop-target');}});
    head.addEventListener('dragleave',()=>head.classList.remove('drop-target'));
    head.addEventListener('drop',async event=>{event.preventDefault();head.classList.remove('drop-target');const id=event.dataTransfer.getData('application/x-orbit-tab');if(id)await send('moveTab',{id,folderId:folder.id});});return group;
  },(group,folder)=>{
    const p=group._parts,children=tabs.filter(tab=>tab.folderId===folder.id);
    group.classList.toggle('expanded',!folder.collapsed);
    group.style.setProperty('--folder-tint',/^#[a-f0-9]{6}$/i.test(folder.color||'')?folder.color:'var(--accent)');
    p.head.setAttribute('aria-expanded',String(!folder.collapsed));p.head.setAttribute('aria-label',folder.name+' 폴더');
    replaceIcon(p.arrow,folder.collapsed?'chevronRight':'chevronDown');p.name.textContent=folder.name;p.count.textContent=children.length||'';p.list.hidden=folder.collapsed;
    reconcile(p.list,children,tab=>tab.id,tab=>makeTabNode(tab,false),updateTabNode,true);
  });
}
async function openFolderEditor(id,tabId,stack=false){
  const folder=(state.folders||[]).find(entry=>entry.id===id);
  const epoch=await openOverlay('folder-editor');if(epoch!==overlayEpoch)return;
  const noun=stack?'탭 그룹':'폴더';
  const {body}=dialog(folder?noun+' 관리':'새 '+noun,'함께 보고 싶은 탭을 한곳에 모아보세요.');
  const label=el('label','field-label',noun+' 이름'),input=el('input','text-input');
  input.id='folderNameInput';input.value=folder?.name||'';input.maxLength=60;input.placeholder='예: 프로젝트 조사';
  label.htmlFor=input.id;body.append(label,input);
  const color=el('input','appearance-color');color.type='color';color.value=folder?.color||'#8795dc';
  if(stack){const colorLabel=el('label','appearance-row','그룹 색상');colorLabel.append(color);body.append(colorLabel);}
  const actions=el('div','dialog-actions');
  if(folder){
    const remove=button('secondary-button',stack?'그룹 해제':'폴더 삭제','trash',async()=>{if(await send('deleteFolder',{id}))await closeOverlay();});
    remove.append(document.createTextNode(stack?'그룹 해제':'폴더만 삭제'));actions.append(remove);
  }
  const save=button('primary-button',noun+' 저장',null,async()=>{
    if(!input.value.trim()){input.focus();return;}
    const payload={id,tabId,name:input.value,...(stack?{color:color.value}:{})};
    if(await send(folder?'renameFolder':'createFolder',payload))await closeOverlay();
  });
  save.textContent=folder?'저장':'만들기';actions.append(save);body.append(actions);
  input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();save.click();}});input.focus();
}
async function openTabLibrary(){
  const epoch=await openOverlay('tab-library');if(epoch!==overlayEpoch)return;
  const {body}=dialog('탭과 폴더','모든 스페이스의 탭을 찾아 이동하고 정리하세요.','feature-dialog');
  const tools=el('div','library-tools');
  const add=button('secondary-button','새 폴더','folderPlus',()=>openFolderEditor());add.append(document.createTextNode('새 폴더'));
  const archive=button('secondary-button','고정되지 않은 탭 모두 보관','archive',async()=>{await closeOverlay();await send('archiveAll');});archive.append(document.createTextNode('일반 탭 보관'));tools.append(add,archive);body.append(tools);
  const input=el('input','text-input library-search');input.placeholder='탭 제목 또는 주소로 검색';input.setAttribute('aria-label','탭 검색');body.append(input);
  const list=el('div','library-list');body.append(list);
  const draw=()=>{
    const query=input.value.toLowerCase();list.replaceChildren();
    for(const tab of state.tabs.filter(entry=>(entry.title+' '+entry.url).toLowerCase().includes(query))){
      const row=el('div','library-row'),open=button('library-open',tab.title,null,async()=>{await closeOverlay();if(tab.spaceId!==state.activeSpaceId)await send('switchSpace',{id:tab.spaceId});await send('activateTab',{id:tab.id});});
      const text=el('span','library-copy');text.append(el('strong','',tab.title||'새 탭'),el('small','',(state.spaces.find(space=>space.id===tab.spaceId)?.name||'')+' · '+siteName(tab.url)));open.append(favicon(tab),text);
      attachContextMenu(open,'tab',tab.id);row.append(open,button('icon-button','탭 관리','more',()=>openTabMenu(tab)));list.append(row);
    }
  };input.addEventListener('input',draw);draw();input.focus();
}
async function openFavorites(){
  const epoch=await openOverlay('favorites');if(epoch!==overlayEpoch)return;
  const {body}=dialog('즐겨찾기','스페이스를 바꾸어도 자주 찾는 사이트를 가까이.');
  if(!(state.favorites||[]).length){body.append(el('p','settings-description','웹페이지에서 상단 별 버튼이나 Ctrl + D로 즐겨찾기에 추가하세요.'));return;}
  for(const item of state.favorites){
    const row=el('div','library-row'),open=button('library-open',item.title,null,async()=>{await closeOverlay();await send('openFavorite',{id:item.id});});
    const copy=el('span','library-copy');copy.append(el('strong','',item.title),el('small','',siteName(item.url)));open.append(favicon(item),copy);
    const remove=button('icon-button','즐겨찾기 제거','close',async()=>{await send('removeFavorite',{id:item.id});await openFavorites();});row.append(open,remove);body.append(row);
  }
}
async function openArchives(){
  const epoch=await openOverlay('archives');if(epoch!==overlayEpoch)return;
  const {body}=dialog('닫은 탭 보관함',state.incognito?'시크릿 창의 닫은 탭은 기록하지 않습니다.':'최근 닫은 탭을 다시 이어서 보세요.','feature-dialog');
  const list=el('div','library-list');list.id='archiveList';body.append(list);updateArchives();
}
function updateArchives(){
  const list=$('archiveList');if(!list)return;list.replaceChildren();
  if(!(state.archivedTabs||[]).length){list.append(el('p','settings-description','보관된 탭이 없습니다.'));return;}
  for(const tab of state.archivedTabs){
    const row=button('library-row library-open',tab.title,null,async()=>{await closeOverlay();await send('reopenTab',{id:tab.id});});
    const copy=el('span','library-copy');copy.append(el('strong','',tab.title),el('small','',siteName(tab.url)));row.append(favicon(tab),copy,icon('restoreTab'));list.append(row);
  }
  const clear=button('text-button','보관함 비우기',null,()=>send('clearArchive'));clear.textContent='보관함 비우기';list.append(clear);
}
async function openExtensions(){
  const epoch=await openOverlay('extensions');if(epoch!==overlayEpoch)return;
  const {body}=dialog('확장 프로그램','현재 스페이스에 설치한 확장 프로그램을 관리합니다.','feature-dialog extension-dialog');
  body.append(el('p','settings-description','Chromium을 내장하고 일부 Chrome 확장 API를 지원합니다. 폴더 또는 ZIP을 선택해 권한을 확인하고 설치하세요. 승인한 확장은 재시작 후에도 복원됩니다. Chrome 웹 스토어 직접 설치와 모든 확장의 호환은 지원하지 않습니다.'));
  const tools=el('div','extension-tools');
  for(const [label,glyph,name] of [['폴더에서 설치','folder','loadExtension'],['ZIP에서 설치','plus','installExtensionZip']]){
    const add=button('secondary-button extension-add',label,glyph,()=>send(name));add.append(document.createTextNode(label));add.disabled=state.incognito;tools.append(add);
  }
  body.append(tools);
  const list=el('div','library-list extension-list');list.id='extensionList';body.append(list);updateExtensions();
}
function updateExtensions(){
  const list=$('extensionList');if(!list)return;
  const entries=state.extensions||[];
  if(!entries.length){list.replaceChildren(el('p','settings-description',state.incognito?'시크릿 창에서는 확장 프로그램을 사용하지 않습니다.':'설치한 확장 프로그램이 없습니다. 폴더 또는 ZIP에서 추가하세요.'));return;}
  list.querySelector('.settings-description')?.remove();
  reconcile(list,entries,entry=>entry.id,entry=>{
    const row=el('div','library-row extension-row'),copy=el('span','library-copy'),name=el('strong'),detail=el('small'),mark=el('span','extension-mark');
    mark.append(entry.compatibility==='orbit-rpc'?el('span','orbit-mark'):icon('extension'));copy.append(name,detail);
    const open=button('icon-button','확장 프로그램 열기','external',()=>send('showExtension',{id:entry.id}));
    const toggle=button('toggle',entry.name+' 사용',null,async()=>{toggle.disabled=true;try{const current=state.extensions.find(item=>item.id===entry.id);await send('toggleExtension',{id:entry.id,enabled:current?.enabled===false});}finally{toggle.disabled=false;}});
    toggle.setAttribute('role','switch');
    row.append(mark,copy,open,toggle,button('icon-button','확장 프로그램 제거','trash',()=>send('removeExtension',{id:entry.id})));row._parts={name,detail,open,toggle};return row;
  },(row,entry)=>{
    row._parts.name.textContent=entry.name;
    row._parts.detail.textContent=entry.compatibility==='orbit-rpc'?'Yuwol 호환 연결 · '+(entry.connection?.connected?'RPC 앱 연결됨':'RPC 앱 연결 대기')+' · '+entry.version:(entry.error||((entry.enabled?'사용 중':'사용 안 함')+' · '+entry.version));
    row._parts.toggle.hidden=entry.compatibility==='orbit-rpc';
    row._parts.toggle.setAttribute('aria-checked',String(entry.enabled!==false));
    row._parts.toggle.setAttribute('aria-label',entry.name+' 사용');
    row._parts.open.disabled=entry.enabled===false;
    row.classList.toggle('extension-disabled',entry.enabled===false);
  });
}
function openFind(){
  $('findToolbar').hidden=false;$('findInput').focus();$('findInput').select();
  if($('findInput').value)send('find',{query:$('findInput').value});
}
async function closeFind(){
  $('findToolbar').hidden=true;await send('stopFind');
}
async function openHelp(){
  const epoch=await openOverlay('help');if(epoch!==overlayEpoch)return;
  const {body}=dialog('Yuwol 사용하기','생각의 흐름을 끊지 않는 작은 단축키들.','feature-dialog');
  for(const [label,keys] of [['주소 입력 / 새 탭','Ctrl L / Ctrl T'],['열린 탭과 닫은 탭 검색','Ctrl Shift A'],['새 창 / 새 시크릿 창','Ctrl N / Ctrl Shift N'],['즐겨찾기 추가·제거','Ctrl D'],['닫은 탭 다시 열기','Ctrl Shift T'],['페이지에서 찾기','Ctrl F'],['확대 / 축소 / 초기화','Ctrl + / Ctrl - / Ctrl 0'],['인쇄 / PDF 저장','Ctrl P / Ctrl Shift P'],['사이드바 접기·펼치기','Ctrl B'],['설정 / 다운로드','Ctrl , / Ctrl J'],['개발자 도구','F12']]){
    const row=el('div','help-shortcut');row.append(el('span','',label),el('kbd','',keys));body.append(row);
  }
  body.append(el('p','settings-footnote','북마크 가져오기는 다른 브라우저에서 내보낸 HTML 파일이나 Chromium Bookmarks JSON을 사용합니다. 로그인·암호는 가져오지 않습니다. 시크릿 창도 방문 사이트·네트워크 운영자로부터 활동을 숨기는 기능은 아닙니다.'));
}

async function openProfileCard(){
  if(!state)return;
  const epoch=await openOverlay('card');
  if(epoch!==overlayEpoch)return;
  const {body}=dialog('내 Yuwol 카드','이름과 소개를 바꾸면 미리보기에 바로 반영됩니다.','card-dialog');
  const layout=el('div','card-layout'),poster=el('figure','card-poster'),canvas=el('canvas','orbit-profile-card');
  canvas.id='orbitCardCanvas';
  canvas.width=800;
  canvas.height=1180;
  canvas.setAttribute('aria-label','나의 Yuwol 프로필 카드');
  poster.append(el('span','card-eyebrow','미리보기'),canvas,el('figcaption','','800 × 1180 · PNG'));

  const controls=el('div','card-controls');
  controls.append(el('h3','','프로필'));
  function field(label,id,value,limit){
    const caption=el('label','field-label',label),input=el('input','text-input');
    input.id=id;input.maxLength=limit;input.value=value;caption.htmlFor=id;
    controls.append(caption,input);
    return input;
  }
  const name=field('표시 이름','cardDisplayName',state.profile?.displayName||'나',40);
  const tagline=field('한 줄 소개','cardTagline',state.profile?.tagline||'나만의 궤도',80);
  const preview=()=>drawProfileCard(canvas,{...state.profile,displayName:name.value,tagline:tagline.value});
  async function apply(extra={}){
    const result=await send('profile',{displayName:name.value,tagline:tagline.value,...extra});
    if(result)preview();
    return result;
  }
  function cardAction(style,label,text,glyph,handler){
    const control=button(style,label,glyph,handler);
    control.append(document.createTextNode(text));
    return control;
  }
  const shuffle=cardAction('secondary-button card-style','카드 모양 바꾸기','다른 스타일','shuffle',
    ()=>apply({cardSeed:((state.profile?.cardSeed||0)+1)%1000000}));
  controls.append(shuffle);

  const actions=el('div','card-actions');
  const exportCard=action=>async()=>{
    const saved=await apply();
    if(!saved)return;
    drawProfileCard(canvas,saved.profile);
    await send(action,{dataURL:canvas.toDataURL('image/png')});
  };
  actions.append(
    cardAction('primary-button','카드 PNG 저장','PNG 저장','save',exportCard('saveCard')),
    cardAction('secondary-button','카드 이미지 복사','이미지 복사','copy',exportCard('copyCard'))
  );
  controls.append(actions,el('p','settings-description','카드는 이 기기에 저장됩니다. PNG로 저장하거나 복사해 공유할 수 있어요.'));
  for(const input of [name,tagline]){
    input.addEventListener('input',preview);
    input.addEventListener('change',()=>apply());
  }
  layout.append(poster,controls);
  body.append(layout);
  preview();
}

const cardPalettes=[
  {paper:'#f4f6ff',ink:'#192442',muted:'#566384',mid:'#323e8e',deep:'#111838',light:'#a5bbff',ribbon:'#b0a5ff',glint:'#f5c6e9'},
  {paper:'#f1faf8',ink:'#143833',muted:'#496963',mid:'#256c69',deep:'#102d36',light:'#a9f2db',ribbon:'#79d1d2',glint:'#e5fff1'},
  {paper:'#fff5f2',ink:'#45213e',muted:'#7c566d',mid:'#83426e',deep:'#361833',light:'#ffc3b6',ribbon:'#e18dce',glint:'#ffe2ca'},
  {paper:'#f6f3ff',ink:'#292344',muted:'#635579',mid:'#50428c',deep:'#1e193a',light:'#d6baff',ribbon:'#8cafff',glint:'#e7dbff'},
];
const cardGraphemes=new Intl.Segmenter('ko',{granularity:'grapheme'});

function cardTextLines(ctx,text,width){
  const lines=[];
  let line='';
  for(const {segment} of cardGraphemes.segment(text)){
    if(line&&ctx.measureText(line+segment).width>width){
      lines.push(line.trimEnd());
      line='';
    }
    if(line||segment.trim())line+=segment;
  }
  if(line)lines.push(line.trimEnd());
  return lines;
}

function drawProfileCard(canvas,profile={}){
  const ctx=canvas.getContext('2d');
  const palette=cardPalettes[(profile.cardSeed||0)%cardPalettes.length];
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.beginPath();
  ctx.roundRect(0,0,800,1180,36);
  ctx.fillStyle=palette.paper;
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(38,38,724,613,28);
  ctx.clip();
  const field=ctx.createLinearGradient(38,38,762,651);
  field.addColorStop(0,palette.mid);
  field.addColorStop(1,palette.deep);
  ctx.fillStyle=field;
  ctx.fillRect(38,38,724,613);
  const glow=ctx.createRadialGradient(363,300,25,363,300,345);
  glow.addColorStop(0,palette.light+'69');
  glow.addColorStop(1,palette.light+'00');
  ctx.fillStyle=glow;
  ctx.fillRect(38,38,724,613);

  const ribbon=ctx.createLinearGradient(235,198,569,530);
  ribbon.addColorStop(0,'#fff');
  ribbon.addColorStop(.48,palette.glint);
  ribbon.addColorStop(1,palette.ribbon);
  ctx.save();
  ctx.translate(227,164);ctx.scale(1.35,1.35);
  ctx.fillStyle=ribbon;
  ctx.fill(new Path2D('M181 37C133 21 82 42 57 84C29 133 47 196 96 222C145 248 204 226 229 180C193 197 151 184 131 151C109 115 123 67 160 47C167 43 174 40 181 37Z'));
  ctx.fillStyle=palette.glint;
  ctx.fill(new Path2D('M198 66C198 81 208 91 223 91C208 91 198 101 198 116C198 101 188 91 173 91C188 91 198 81 198 66Z'));
  ctx.restore();
  ctx.fillStyle='#fff';
  ctx.font='700 23px "Segoe UI", sans-serif';
  ctx.fillText('YUWOL',74,103);
  ctx.font='500 18px "Segoe UI", sans-serif';
  ctx.textAlign='right';
  ctx.fillText('PROFILE',726,103);
  ctx.restore();

  const name=profile.displayName?.trim()||'나';
  const tagline=profile.tagline?.trim()||'나만의 궤도';
  const font='"Segoe UI Variable Text", "Segoe UI", "Malgun Gothic", sans-serif';
  ctx.fillStyle=palette.ink;
  for(let size=69;size>=30;size-=3){
    ctx.font='650 '+size+'px '+font;
    if(ctx.measureText(name).width<=664)break;
  }
  ctx.fillText(name,68,776,664);
  ctx.font='32px '+font;
  ctx.fillStyle=palette.muted;
  cardTextLines(ctx,tagline,664).slice(0,4).forEach((line,index)=>ctx.fillText(line,68,842+index*42));

  ctx.fillStyle=palette.muted+'40';
  ctx.fillRect(68,1048,664,2);
  ctx.fillStyle=palette.muted;
  ctx.font='600 20px "Segoe UI", sans-serif';
  ctx.fillText('YUWOL CARD',68,1106);
  const joined=new Date(profile.joinedAt||Date.now());
  ctx.textAlign='right';
  ctx.font='20px "Segoe UI", sans-serif';
  ctx.fillText(joined.toLocaleDateString('ko-KR',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Seoul'}),732,1106);
  ctx.textAlign='left';
}

document.addEventListener('DOMContentLoaded',()=>{
  $('moreButton').addEventListener('click',openAppMenu);
  $('favoriteButton').addEventListener('click',()=>{if(activeTab())send('favoriteTab',{id:state.activeTabId});});
  let findTimer;
  $('findInput').addEventListener('input',()=>{clearTimeout(findTimer);findTimer=setTimeout(()=>send('find',{query:$('findInput').value}),120);});
  $('findInput').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();send('find',{query:$('findInput').value,forward:!event.shiftKey,findNext:true});}else if(event.key==='Escape'){event.preventDefault();closeFind();}});
  $('findPrevious').addEventListener('click',()=>send('find',{query:$('findInput').value,forward:false,findNext:true}));$('findNext').addEventListener('click',()=>send('find',{query:$('findInput').value,forward:true,findNext:true}));$('findClose').addEventListener('click',closeFind);
});
async function openPasswords(){
  if(!state)return;
  const epoch=await openOverlay('passwords');if(overlayKind!=='passwords'||epoch!==overlayEpoch)return;
  const {body}=dialog('비밀번호 관리자','현재 스페이스의 로그인 정보를 이 기기에 보관합니다.');body.classList.add('password-manager');
  if(state.incognito){body.append(el('p','settings-description','시크릿 창에서는 비밀번호 저장소를 사용하지 않습니다.'));return;}
  const result=await send('passwordList');if(overlayKind!=='passwords'||epoch!==overlayEpoch)return;
  if(!result?.available){body.append(el('p','settings-description','Windows 암호화를 사용할 수 없어 저장소를 열지 않았습니다.'));return;}
  const save=button('primary-button','현재 페이지 로그인 저장','lock',async()=>{await closeOverlay();await send('passwordSave');});save.append(document.createTextNode('현재 페이지 로그인 저장'));body.append(save);
  const search=el('input','text-input');search.placeholder='사이트 또는 아이디 검색';search.setAttribute('aria-label','저장된 로그인 검색');body.append(search);
  const list=el('div','password-list');body.append(list);
  const refresh=()=>{list.replaceChildren();const query=search.value.toLowerCase();const entries=result.entries.filter(r=>(r.origin+' '+r.username).toLowerCase().includes(query));
    if(!entries.length){list.append(el('p','settings-description',query?'일치하는 계정이 없습니다.':'저장된 계정이 없습니다. HTTPS 로그인 화면에서 로그인하면 저장을 제안합니다.'));return;}
    for(const entry of entries){const row=el('div','library-row password-row'),copy=el('div','library-copy');copy.append(el('strong','',new URL(entry.origin).host),el('small','',entry.username||'아이디 없음'));row.append(icon('lock'),copy);
      const fill=button('secondary-button','로그인 정보 입력',null,async()=>{await closeOverlay();await send('passwordFill',{id:entry.id});});fill.textContent='입력';fill.disabled=result.origin!==entry.origin;row.append(fill,button('icon-button','저장된 로그인 삭제','trash',async()=>{await send('passwordDelete',{id:entry.id});await openPasswords();}));list.append(row);}
  };search.addEventListener('input',refresh);refresh();body.append(el('p','settings-footnote','저장 계정은 스페이스별로 분리됩니다. 같은 HTTPS 사이트에 저장 계정이 하나면 빈 로그인 폼에 자동 입력합니다. 비밀번호 원문은 관리 화면·클립보드에 표시하지 않습니다.'));
}

async function openHistory(){
  if(!state)return;
  const epoch=await openOverlay('history');
  if(overlayKind!=='history'||epoch!==overlayEpoch)return;
  const {body}=dialog('검색·방문 기록','현재 스페이스에 저장한 최근 기록입니다.');
  if(state.incognito){body.append(el('p','settings-description','시크릿 창에서는 기록을 저장하거나 표시하지 않습니다.'));return;}
  const rows=(state.history||[]).filter(r=>r.spaceId===state.activeSpaceId);
  const clear=button('secondary-button','현재 스페이스 기록 모두 삭제','trash',async()=>{await send('clearHistory');await openHistory();});
  clear.append(document.createTextNode('모두 삭제'));body.append(clear);
  const list=el('div','password-list');
  if(!rows.length)list.append(el('p','settings-description','저장된 기록이 없습니다.'));
  for(const entry of rows){
    const row=el('div','library-row');
    const open=button('library-open',entry.title,null,async()=>{await closeOverlay();await send('navigate',{input:entry.value});});
    const copy=el('span','library-copy');
    copy.append(el('strong','',entry.title||entry.value),el('small','',(entry.kind==='search'?'검색 · ':'방문 · ')+entry.value));
    const image=entry.kind==='visit'?favicon({url:entry.value,faviconURL:entry.faviconURL}):icon('search');
    open.append(image,copy);
    row.append(open,button('icon-button','기록 삭제','trash',async()=>{await send('deleteHistory',{kind:entry.kind,value:entry.value});await openHistory();}));
    list.append(row);
  }
  body.append(list);
}
