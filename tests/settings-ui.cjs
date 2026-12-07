'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {_electron:electron}=require('playwright');
const evidence=path.resolve(__dirname,'..','..');
const appDir=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><title>Draft fixture</title><textarea id=draft>Keep this text</textarea>'));
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const profile=await fs.mkdtemp(path.join(os.tmpdir(),'orbit-dia-ui-'));let app;
 try{
  app=await electron.launch({args:[appDir],env:{...process.env,ORBIT_TEST_MODE:'1',ORBIT_PROFILE:profile}});
  const ui=await app.firstWindow(),errors=[];ui.on('pageerror',e=>errors.push(e.message));
  const action=(name,payload={})=>ui.evaluate(([name,payload])=>window.browser.action(name,payload),[name,payload]);
  const waitState=async check=>{for(let i=0;i<80;i++){const next=await ui.evaluate(()=>window.browser.getState());if(check(next))return next;await new Promise(r=>setTimeout(r,100));}throw new Error('State did not settle: '+await ui.locator('#toastText').textContent());};
  await ui.waitForFunction(()=>document.querySelector('.seoul-start[data-layout="focus"]'));
  await ui.getByRole('button',{name:'열린 탭 찾기',exact:true}).click();
  await ui.getByRole('dialog',{name:'탭 검색'}).waitFor();await ui.keyboard.press('Escape');
  await action('appearance',{theme:'dark',tabPosition:'side'});
  await ui.locator('#homeButton').click();
  const menu=ui.getByRole('menu',{name:'Orbit 메뉴'});
  await menu.locator('[data-action="view-menu"]').click();
  await menu.locator('[data-action="split"]').waitFor();
  await ui.keyboard.press('ArrowLeft');
  await menu.locator('[data-action="settings"]').waitFor();
  await ui.screenshot({path:path.join(evidence,'orbit-dia-menu.png')});
  await ui.keyboard.press('Escape');
  await ui.locator('#settingsButton').click();
  const hub=ui.getByRole('region',{name:'설정',exact:true});
  await hub.waitFor();
  assert.equal((await ui.evaluate(()=>window.browser.getState())).tabs.find(t=>t.url==='orbit://settings').url,'orbit://settings');
  await hub.getByRole('button',{name:'모양과 시작 페이지',exact:true}).click();
  await hub.getByLabel('시작 화면',{exact:true}).selectOption('seoul');
  await hub.getByLabel('테마',{exact:true}).selectOption('dark');
  await ui.screenshot({path:path.join(evidence,'orbit-dia-settings.png')});
  await hub.getByLabel('설정 검색',{exact:true}).fill('Google');
  await hub.getByRole('switch',{name:'Google 추천 검색어'}).waitFor();
  await hub.getByLabel('설정 검색',{exact:true}).fill('');
  await hub.getByRole('button',{name:'프로필과 스페이스',exact:true}).click();
  assert.equal(await hub.locator('.settings-profile').isVisible(),true);
  await hub.getByRole('button',{name:'웹 앱',exact:true}).click();
  assert.equal(await hub.locator('.settings-app').count(),12);
  assert.equal(await hub.getByText('Connected',{exact:true}).count(),0);
  const github=hub.locator('.settings-app').filter({has:ui.getByText('GitHub',{exact:true})});
  await github.getByRole('button',{name:'고정',exact:true}).click();
  await waitState(next=>next.tabs.some(tab=>tab.url.startsWith('https://github.com')&&tab.pinned));
  let appState=await ui.evaluate(()=>window.browser.getState());
  const githubTab=appState.tabs.find(tab=>{try{return new URL(tab.url).hostname==='github.com';}catch{return false;}});
  assert.ok(githubTab?.pinned);
  await ui.locator('#settingsButton').click();
  await hub.getByRole('button',{name:'웹 앱',exact:true}).click();
  await hub.locator('.settings-app').filter({has:ui.getByText('GitHub',{exact:true})}).getByRole('button',{name:'고정 해제',exact:true}).click();
  await waitState(next=>next.tabs.some(tab=>tab.url.startsWith('https://github.com')&&!tab.pinned));
  appState=await ui.evaluate(()=>window.browser.getState());
  assert.equal(appState.tabs.find(tab=>tab.id===githubTab.id).pinned,false);
  await hub.getByRole('button',{name:'키보드 단축키',exact:true}).click();
  await hub.getByText('Ctrl + T',{exact:true}).waitFor();
  await action('newTab');await ui.waitForFunction(()=>document.querySelector('.seoul-start[data-layout="seoul"]'));
  await action('appearance',{startLayout:'focus'});await ui.waitForFunction(()=>document.querySelector('.seoul-start[data-layout="focus"]'));
  await ui.emulateMedia({reducedMotion:'reduce'});
  await ui.screenshot({path:path.join(evidence,'orbit-dia-newtab.png')});
  const opened=await action('navigate',{input:origin+'/draft'});
  let id;
  for(let i=0;i<60;i++){id=await app.evaluate(({webContents},origin)=>webContents.getAllWebContents().find(wc=>wc.getURL()===origin+'/draft'&&!wc.isLoading())?.id,origin);if(id)break;await new Promise(r=>setTimeout(r,100));}
  assert.ok(id);
  await app.evaluate(({webContents},id)=>webContents.fromId(id).executeJavaScript('window.onbeforeunload=e=>{e.preventDefault();e.returnValue="";};document.querySelector("#draft").focus();true',true),id);
  let next=app.waitForEvent('window');
  let closing=action('closeTab',{id:opened.activeTabId});
  let prompt=await next;
  await prompt.getByRole('alertdialog').waitFor();
  await prompt.screenshot({path:path.join(evidence,'orbit-dia-leave.png')});
  await prompt.keyboard.press('Escape').catch(error=>{if(!prompt.isClosed())throw error;});
  let result=await closing;
  assert.ok(result.tabs.some(t=>t.id===opened.activeTabId));
  assert.equal(await app.evaluate(({webContents},id)=>webContents.fromId(id).executeJavaScript('document.querySelector("#draft").value'),id),'Keep this text');
  next=app.waitForEvent('window');closing=action('closeTab',{id:opened.activeTabId});prompt=await next;
  await prompt.getByRole('button',{name:'나가기',exact:true}).click().catch(error=>{if(!prompt.isClosed())throw error;});result=await closing;
  assert.equal(result.tabs.some(t=>t.id===opened.activeTabId),false);
  assert.deepEqual(errors,[]);
  console.log('PASS full-page settings, categories and search, layout switch, and custom Stay/Leave preserving drafts');
 }finally{
  try{if(app){await app.evaluate(({webContents})=>Promise.all(webContents.getAllWebContents().filter(wc=>wc.getURL().startsWith('http://127.0.0.1:')).map(wc=>wc.executeJavaScript('window.onbeforeunload=null').catch(()=>{})))).catch(()=>{});await app.close();}}
  finally{server.closeAllConnections();await new Promise(r=>server.close(r));await fs.rm(profile,{recursive:true,force:true,maxRetries:3});}
 }
})().catch(error=>{console.error(error);process.exitCode=1});

