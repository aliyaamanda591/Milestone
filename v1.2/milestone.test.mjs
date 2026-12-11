import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { test } from 'node:test';
import vm from 'node:vm';
import { createLocalServer } from './serve-local.mjs';

const html = await readFile(new URL('./Milestone-Supabase-v1.2.html', import.meta.url), 'utf8');
const script = new vm.Script(html.match(/<script>\s*([\s\S]*?)<\/script>/)[1]);
const localUrl = 'http://localhost:8000/Milestone-Supabase-v1.2.html';
const user = id => ({ user: { id, email: id + '@example.test' } });
const goal = (id, items = []) => ({ id, name: id, icon: '🎯', target: 1000, items });
const deposit = a => ({ a, s: 'Gaji', b: 'BCA', d: '2026-12-06', t: 'dep' });
const delay = () => new Promise(resolve => setTimeout(resolve, 10));

class Element {
  constructor(tagName) { this.tagName = tagName; this.children = []; this.attributes = {}; this.hidden = false; this.style = {}; }
  append(...children) { this.children.push(...children); for (const child of children) if (child instanceof Element) child.parent = this; }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  querySelectorAll() { return []; }
  reportValidity() { return !this.required || !!this.value && this.value.length >= (this.minLength || 0); }
  focus() {}
  scrollIntoView() {}
  get value() { return this.inputValue ?? ''; }
  set value(value) { this.inputValue = value; }
}
function find(root, predicate) {
  if (!(root instanceof Element))return undefined;
  if (predicate(root))return root;
  for (const child of root.children) {
    const match = find(child, predicate);
    if (match)return match;
  }
}
function createBackend() {
  const rows = new Map();
  return {
    rows, operations: [], nextWrite: null,
    async query(operation, identity, id, version, payload) {
      this.operations.push({operation,id});
      if (!identity || identity.user.id !== id)return { error: { status: 401 } };
      const current = rows.get(id);
      if (operation === 'select')return { data: structuredClone(current ?? null) };
      if (this.nextWrite === 'reject') {
        this.nextWrite = null;
        return { error: { status: 503 } };
      }
      if (operation === 'insert' && current)return { error: { code: '23505' } };
      if (operation === 'update' && (!current || current.updated_at !== version))return { data: null };
      rows.set(id, structuredClone(payload));
      if (this.nextWrite === 'loseResponse') {
        this.nextWrite = null;
        return { error: { status: 503 } };
      }
      return { data: structuredClone(payload) };
    },
  };
}
async function setup(backend = createBackend(), options = {}) {
  let identity = options.identity ?? null;
  const nodes = Object.fromEntries(['view','status','nav','sync-actions','sync-comparison'].map(id=>[id,new Element(id)]));
  const calls = [];
  const navigations = [];
  const oauthUrl = 'https://jzvuqjulrsufhhziaysw.supabase.co/auth/v1/authorize?provider=google';
  let listener;
  const response = (action, fallback) => options.responses?.[action] ?? fallback;
  const auth = {
    onAuthStateChange(callback){listener=callback;},
    async getSession(){
      if(options.recovery) setTimeout(()=>listener('PASSWORD_RECOVERY',identity),0);
      return {data:{session:identity}};
    },
    async signInWithPassword(args){
      calls.push(['login',structuredClone(args)]);
      const result=response('login',{data:{session:user('a')}});
      if(result.data?.session)identity=result.data.session;
      return result;
    },
    async signInWithOAuth(args){calls.push(['google',structuredClone(args)]);return response('google',{data:{url:oauthUrl}});},
    async signUp(args){calls.push(['signup',structuredClone(args)]);return response('signup',{data:{session:null}});},
    async resend(args){calls.push(['resend',structuredClone(args)]);return response('resend',{});},
    async resetPasswordForEmail(...args){calls.push(['reset',structuredClone(args)]);return response('reset',{});},
    async updateUser(args){calls.push(['update',structuredClone(args)]);return response('update',{});},
    async signOut(args){calls.push(['logout',structuredClone(args)]);identity=null;listener?.('SIGNED_OUT',null);return {};},
  };
  const document = {
    getElementById: id=>nodes[id]??find(nodes.view,node=>node.id===id),
    createElement: tag=>new Element(tag),
    createElementNS: (_,tag)=>new Element(tag),
    documentElement:{dataset:{}},
    addEventListener(){},
  };
  const client = {
    auth,
    from(table){
      assert.equal(table,'milestone_data');
      let operation,id,version,payload;
      const query={
        select(){operation??='select';return this;},
        update(value){operation='update';payload=value;return this;},
        insert(value){operation='insert';id=value.user_id;payload=value;return this;},
        eq(key,value){if(key==='user_id')id=value;else version=value;return this;},
        is(key,value){return this.eq(key,value);},
        maybeSingle(){return backend.query(operation,identity,id,version,payload);},
      };
      return query;
    },
  };
  const location=new URL(options.url??localUrl);
  location.assign=url=>navigations.push(url);
  const context=vm.createContext({
    document,window:{supabase:{createClient:()=>client},addEventListener(){}},
    location,history:{replaceState(){}},
    URL,URLSearchParams,Date,AbortSignal,crypto:{randomUUID},setTimeout,confirm:()=>true,
    fetch:async url=>{
      assert.equal(url,'https://jzvuqjulrsufhhziaysw.supabase.co/auth/v1/settings');
      return {ok:true,json:async()=>({external:{google:options.googleEnabled??true}})};
    },
    scrollTo(){},matchMedia:()=>({matches:true}),alert(message){throw Error(message);},
    localStorage:{getItem:key=>options.storage?.[key]??null},
  });
  script.runInContext(context);
  const run=source=>vm.runInContext(source,context);
  const button=label=>find(nodes.view,node=>node.tagName==='button'&&node.textContent===label);
  const field=id=>document.getElementById(id);
  const submit=async()=>{
    find(nodes.view,node=>node.tagName==='form').onsubmit({preventDefault(){}});
    await delay();
  };
  await delay();
  if(options.recovery){
    for(let attempt=0;attempt<20&&!run('recovery');attempt++)await delay();
    assert.equal(run('recovery'),true,'event PASSWORD_RECOVERY harus membuka formulir password baru');
  }
  return {
    calls,navigations,nodes,run,button,field,submit,backend,
    switchTo(id){identity=id?user(id):null;listener(id?'SIGNED_IN':'SIGNED_OUT',identity);},
  };
}

test('HTML disajikan di localhost, ruang backup tidak ikut disajikan', async () => {
  const server=createLocalServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  try{
    const base='http://127.0.0.1:'+server.address().port;
    const response=await fetch(base+'/Milestone-Supabase-v1.2.html');
    assert.equal(response.status,200);
    assert.equal(await response.text(),html);
    assert.equal((await fetch(base+'/')).status,200);
    assert.equal((await fetch(base+'/Milestone-Supabase-v1.1.backup.html')).status,404);
  }finally{await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
});
test('daftar, kirim ulang verifikasi, redirect, dan cegah kirim ulang berulang', async () => {
  const app=await setup();
  const switcher=app.button('Daftar akun');
  assert.equal(switcher.parent.className,'seg auth-switch');
  app.button('Daftar akun').onclick();
  assert.ok(app.button('Buat akun'));
  assert.ok(app.button('Masuk dengan Google'));
  assert.equal(app.field('auth-password').attributes['aria-describedby'],'password-hint');
  app.field('auth-email').value='a@example.test';
  app.field('auth-password').value='contoh-aman';
  await app.submit();
  assert.match(app.run('authMessage'),/kotak masuk atau folder spam/);
  app.button('Kirim ulang email verifikasi').onclick();
  await delay();
  app.button('Kirim ulang email verifikasi').onclick();
  await delay();
  assert.deepEqual(app.calls.map(([action])=>action),['signup','resend']);
  assert.equal(app.calls[0][1].options.emailRedirectTo,localUrl);
  assert.equal(app.calls[1][1].options.emailRedirectTo,localUrl);
});
test('pesan login belum terverifikasi, password salah dan kontrol tampil password',async()=>{
  const responses={login:{error:{code:'email_not_confirmed'}}};
  const app=await setup(undefined,{responses});
  app.field('auth-email').value='a@example.test';
  app.field('auth-password').value='salah';
  const toggle=find(app.nodes.view,node=>node.attributes['aria-controls']==='auth-password');
  assert.equal(toggle.parent,app.field('auth-password').parent);
  assert.equal(toggle.parent.className,'auth-password-field');
  assert.equal(toggle.attributes['aria-label'],'Tampilkan password');
  assert.equal(app.field('auth-password').type,'password');
  assert.ok(find(toggle,node=>node.tagName==='svg'));
  toggle.onclick();
  assert.equal(app.field('auth-password').type,'text');
  assert.equal(toggle.title,'Sembunyikan password');
  assert.equal(toggle.attributes['aria-pressed'],'true');
  toggle.onclick();
  assert.equal(app.field('auth-password').type,'password');
  await app.submit();
  assert.equal(app.button('Kirim ulang email verifikasi').hidden,false);
  assert.match(find(app.nodes.view,node=>node.attributes.role==='alert').textContent,/belum diverifikasi/);
  responses.login={error:{code:'invalid_credentials'}};
  await app.submit();
  assert.match(find(app.nodes.view,node=>node.attributes.role==='alert').textContent,/tidak sesuai/);
});
test('form autentikasi mengenali email terisi dan menjaganya saat pindah ke reset',async()=>{
  const app=await setup();
  const email=app.field('auth-email');
  const password=app.field('auth-password');
  assert.equal(email.type,'email');
  assert.equal(email.name,'email');
  assert.equal(email.autocomplete,'username');
  assert.equal(password.name,'password');
  assert.equal(password.autocomplete,'current-password');
  email.value='pengguna@example.test';
  app.button('Lupa password').onclick();
  assert.equal(app.field('auth-email').autocomplete,'email');
  assert.equal(app.field('auth-email').value,'pengguna@example.test');
  await app.submit();
  assert.deepEqual(app.calls[0],['reset',['pengguna@example.test',{redirectTo:localUrl}]]);
});
test('Google siap diarahkan tanpa email/password dan klik ganda memakai satu permintaan',async()=>{
  const app=await setup();
  const button=app.button('Masuk dengan Google');
  assert.equal(button.parent.children[0],button);
  const screen=find(app.nodes.view,node=>node.className==='auth-screen');
  assert.ok(find(screen,node=>node.className==='auth-intro'));
  assert.ok(find(screen,node=>node.className==='auth-panel'));
  button.onclick();
  button.onclick();
  await delay();
  assert.deepEqual(app.calls,[['google',{
    provider:'google',
    options:{redirectTo:localUrl,queryParams:{prompt:'select_account'},skipBrowserRedirect:true}
  }]]);
  assert.deepEqual(app.navigations,['https://jzvuqjulrsufhhziaysw.supabase.co/auth/v1/authorize?provider=google']);
});
test('Google nonaktif tetap menyediakan login email dan tidak mengalihkan halaman',async()=>{
  const app=await setup(undefined,{googleEnabled:false});
  app.button('Masuk dengan Google').onclick();
  await delay();
  assert.deepEqual(app.navigations,[]);
  assert.deepEqual(app.calls,[]);
  assert.match(find(app.nodes.view,node=>node.attributes.role==='alert').textContent,/Google belum tersedia/);
  assert.equal(app.button('Masuk').disabled,false);
});
test('sesi kembali dari OAuth memuat catatan akun yang sama',async()=>{
  const backend=createBackend();
  backend.rows.set('a',{data:{goals:[goal('tabungan-sebelumnya')]},updated_at:null});
  const app=await setup(backend,{identity:user('a'),url:localUrl+'#type=signup'});
  assert.equal(app.nodes.nav.hidden,false);
  assert.equal(app.run('S.goals[0].name'),'tabungan-sebelumnya');
});
test('lupa password memakai alamat tepat, tautan recovery memanggil update dan keluar',async()=>{
  const app=await setup();
  app.button('Lupa password').onclick();
  app.field('auth-email').value='a@example.test';
  await app.submit();
  assert.deepEqual(app.calls[0],['reset',['a@example.test',{redirectTo:localUrl}]]);
  const recovery=await setup(undefined,{identity:user('a'),recovery:true,url:localUrl+'#type=recovery'});
  assert.equal(recovery.nodes.nav.hidden,true);
  recovery.field('auth-password').value='contoh-baru';
  await recovery.submit();
  assert.deepEqual(recovery.calls.map(([action])=>action),['update','logout']);
  assert.ok(recovery.button('Masuk'));
});
test('tautan kedaluwarsa dan file:// tidak membuka form pemulihan',async()=>{
  const invalid=await setup(undefined,{identity:user('a'),url:localUrl+'#error_code=otp_expired'});
  assert.equal(invalid.nodes.nav.hidden,true);
  assert.match(invalid.run('authMessage'),/kedaluwarsa/);
  const fakeMarker=await setup(undefined,{identity:user('a'),url:localUrl+'#type=recovery'});
  assert.equal(fakeMarker.run('recovery'),false);
  const file=await setup(undefined,{url:'file:///Milestone-Supabase-v1.2.html'});
  assert.match(file.run('authMessage'),/HTTP lokal/);
});
test('login, pemulihan sesi, logout, dan pergantian akun memisahkan data',async()=>{
  const backend=createBackend();
  backend.rows.set('a',{data:{goals:[goal('data-A')]},updated_at:null});
  backend.rows.set('b',{data:{goals:[goal('data-B')]},updated_at:null});
  const app=await setup(backend);
  app.field('auth-email').value='a@example.test';
  app.field('auth-password').value='contoh-aman';
  await app.submit();
  assert.equal(app.run('S.goals[0].name'),'data-A');
  app.switchTo('b');
  await delay();
  assert.equal(app.run('S.goals[0].name'),'data-B');
  await app.run('logout()');
  assert.equal(app.run('S.goals.length'),0);
  assert.equal(app.nodes.nav.hidden,true);
  const refresh=await setup(backend,{identity:user('a')});
  assert.equal(refresh.run('S.goals[0].name'),'data-A');
});
test('dua perangkat menyimpan secara bergantian dan menolak versi lama',async()=>{
  const backend=createBackend();
  const a=await setup(backend,{identity:user('a')});
  const b=await setup(backend,{identity:user('a')});
  a.run('S.goals.push('+JSON.stringify(goal('tabungan',[deposit(100)]))+');save()');
  await a.run('writing');
  assert.match(a.nodes.status.textContent,/Tersimpan/);
  await b.run('reloadCloud()');
  assert.equal(b.run('total(S.goals[0])'),100);
  b.run('S.goals[0].items.push('+JSON.stringify(deposit(50))+');save()');
  await b.run('writing');
  a.run('S.goals[0].items.push('+JSON.stringify(deposit(25))+');save()');
  await a.run('writing');
  assert.equal(a.run('syncState'),'conflict');
  assert.equal(a.run('total(S.goals[0])'),125);
  assert.equal(backend.rows.get('a').data.goals[0].items.length,2);
  await a.run('reloadCloud()');
  assert.equal(a.run('total(S.goals[0])'),150);
});
test('dua perangkat yang sama-sama belum punya baris hanya boleh membuat satu baris',async()=>{
  const backend=createBackend();
  const a=await setup(backend,{identity:user('a')});
  const b=await setup(backend,{identity:user('a')});
  a.run("S.userId='Pertama';save()");
  b.run("S.userId='Kedua';save()");
  await Promise.all([a.run('writing'),b.run('writing')]);
  assert.equal(backend.rows.get('a').data.userId,'Pertama');
  assert.equal(b.run('syncState'),'conflict');
});
test('simpan gagal, ulangi dengan aman saat respons commit hilang, dan baca versi legacy',async()=>{
  const backend=createBackend();
  backend.rows.set('a',{data:{goals:[goal('legacy')]},updated_at:null});
  const app=await setup(backend,{identity:user('a')});
  backend.nextWrite='reject';
  app.run("S.userId='Nama';save()");
  await app.run('writing');
  assert.match(app.nodes.status.textContent,/belum terkonfirmasi/);
  backend.nextWrite='loseResponse';
  await app.run('flushSave()');
  assert.equal(app.run('syncState'),'error');
  await app.run('flushSave()');
  assert.equal(app.run('syncState'),'saved');
  assert.equal(backend.rows.get('a').data.userId,'Nama');
});
test('alamat Vercel dipakai untuk reset password',async()=>{
  const url='https://milestone-seven-sage.vercel.app/';
  const app=await setup(undefined,{url});
  app.button('Lupa password').onclick();
  app.field('auth-email').value='a@example.test';
  await app.submit();
  assert.deepEqual(app.calls[0],['reset',['a@example.test',{redirectTo:url}]]);
});
test('pembaruan satu preferensi mempertahankan isi catatan cloud lama',async()=>{
  const backend=createBackend();
  const legacy={
    goals:[{...goal('lama',[deposit(1500000)]),date:'2027-12-01',stops:['Jakarta'],note:'Catatan lama'}],
    active:'lama',theme:'ungu',pin:'lama',userId:'Pemilik',hide:false,idChanged:true
  };
  backend.rows.set('a',{data:structuredClone(legacy),updated_at:'2026-11-16T10:00:00.123456Z'});
  const app=await setup(backend,{identity:user('a')});
  assert.equal(backend.operations.filter(entry=>entry.operation!=='select').length,0);
  app.run('S.hide=true;save()');
  await app.run('writing');
  const saved=backend.rows.get('a').data;
  const {_milestoneWrite,loggedOut,...accountData}=saved;
  assert.deepEqual(accountData,{...legacy,hide:true});
});
test('impor konfirmasi hanya ketika akun kosong dan sumber tetap tersedia',async()=>{
  const storage={celengan:JSON.stringify({goals:[goal('lama',[deposit(100)])]})};
  const app=await setup(undefined,{identity:user('a'),storage});
  app.run("go('account')");
  assert.ok(app.button('Unduh cadangan sumber'));
  app.button('Impor ke akun ini').onclick();
  await app.run('writing');
  assert.equal(app.backend.rows.get('a').data.goals[0].name,'lama');
  assert.equal(app.button('Impor ke akun ini'),undefined);
  assert.match(storage.celengan,/lama/);
});
test('perhitungan saldo lama tetap bekerja',async()=>{
  const app=await setup();
  assert.equal(app.run("total({items:[{a:500},{a:-50},{a:-200},{a:80}]})"),330);
  assert.equal(app.run("debt([{a:-200,t:'loan'},{a:80,t:'pay'}])"),120);
  assert.equal(app.run("valid([{a:500,b:'A',t:'dep'},{a:-100,b:'B',t:'wd'}])"),false);
});
test('daftar dan detail menampilkan 0,42% untuk Rp1,5 juta dari Rp355 juta',async()=>{
  const backend=createBackend();
  backend.rows.set('a',{data:{goals:[{...goal('Contoh',[deposit(1500000)]),target:355000000}]},updated_at:null});
  const app=await setup(backend,{identity:user('a')});
  const progress=()=>find(app.nodes.view,node=>node.textContent==='0,42%');
  assert.ok(progress());
  app.run("go('detail')");
  assert.ok(progress());
  assert.equal(app.run("progressLabel({target:355000000,items:[{a:1}]})"),'<0,01%');
  assert.equal(app.run("progressLabel({target:355000000,items:[]})"),'0%');
  assert.equal(app.run("progressLabel({target:355000000,items:[{a:354999999}]})"),'99,99%');
  assert.equal(app.run("progressLabel({target:355000000,items:[{a:355000000}]})"),'100%');
  assert.equal(app.run("progressLabel({target:0,items:[]})"),'∞');
});
test('ikon saldo mengubah visibilitas dan menyimpan pilihan akun',async()=>{
  const backend=createBackend();
  backend.rows.set('a',{data:{goals:[goal('Contoh',[deposit(500000)])]},updated_at:null});
  const app=await setup(backend,{identity:user('a')});
  const iconButton=()=>find(app.nodes.view,node=>node.id==='balance-visibility');
  assert.equal(iconButton().attributes['aria-label'],'Sembunyikan saldo');
  assert.equal(iconButton().attributes['aria-pressed'],'false');
  assert.ok(find(iconButton(),node=>node.tagName==='svg'));
  iconButton().onclick();
  assert.equal(iconButton().attributes['aria-pressed'],'true');
  assert.ok(find(app.nodes.view,node=>node.textContent==='Rp••••••'));
  await app.run('writing');
  assert.equal(backend.rows.get('a').data.hide,true);
  iconButton().onclick();
  assert.ok(find(app.nodes.view,node=>node.textContent==='Rp500.000'));
  await app.run('writing');
  assert.equal(backend.rows.get('a').data.hide,false);
});
test('email panjang dan tindakan akun dirender di kartu Info akun',async()=>{
  const identity=user('nama-pengguna-akun-yang-panjang');
  const app=await setup(undefined,{identity});
  app.run("go('account')");
  const email=find(app.nodes.view,node=>node.className==='account-email');
  assert.equal(email.textContent,identity.user.email);
  const actions=find(email.parent,node=>node.className==='account-actions');
  assert.deepEqual(actions.children.map(button=>button.textContent),['Keluar']);
  const sync=find(email.parent,node=>node.textContent==='Sinkronisasi data').parent;
  assert.equal(sync.tagName,'details');
  assert.ok(find(sync,node=>node.textContent==='Muat versi cloud'));
});
test('simulasi setoran menghitung tanggal dan durasi tanpa menyimpan data',async()=>{
  const backend=createBackend();
  const savedGoal={...goal('mobil',[deposit(1500000)]),target:355000000,date:'2027-01-01'};
  backend.rows.set('a',{data:{goals:[savedGoal]},updated_at:null});
  const app=await setup(backend,{identity:user('a')});
  app.run("go('detail')");
  const plan=find(app.nodes.view,node=>node.textContent==='Rencana setoran').parent;
  const grid=find(plan,node=>node.className==='planning-grid');
  assert.equal(grid.children.length,2);
  assert.equal(grid.attributes['data-active'],'target');
  app.button('Simulasi setoran').onclick();
  assert.equal(grid.attributes['data-active'],'simulation');
  assert.equal(app.button('Simulasi setoran').attributes['aria-pressed'],'true');
  const result=()=>find(app.nodes.view,node=>node.className==='simulation-result');
  app.button('Rp5.000.000').onclick();
  assert.equal(app.field('simulation-amount').value,'5.000.000');
  assert.ok(find(result(),node=>node.textContent==='71 bulan dengan setoran Rp5.000.000 per bulan.'));
  const input=app.field('simulation-amount');
  input.value='7.500.000';
  input.oninput();
  assert.ok(find(result(),node=>node.textContent==='48 bulan dengan setoran Rp7.500.000 per bulan.'));
  input.value='0';
  input.oninput();
  assert.match(result().children[0].textContent,/Pilih atau isi/);
  assert.equal(app.run('total(S.goals[0])'),1500000);
  assert.deepEqual(backend.rows.get('a').data.goals,[savedGoal]);
  assert.ok(backend.operations.every(entry=>entry.operation==='select'));
  assert.equal(app.run("monthlyProjection(500,500,'2028-01-31').date.toISOString().slice(0,10)"),'2028-02-29');
  assert.equal(app.run("monthlyProjection(1000000000,1,'2028-01-01').date"),null);
});
test('simulasi menangani mode saldo tersembunyi, target kosong, dan target selesai',async()=>{
  const backend=createBackend();
  backend.rows.set('a',{data:{hide:true,goals:[goal('contoh',[deposit(500)])]},updated_at:null});
  const app=await setup(backend,{identity:user('a')});
  app.run("go('detail')");
  const hasText=label=>find(app.nodes.view,node=>node.textContent===label);
  assert.ok(hasText('Tampilkan saldo untuk melihat simulasi.'));
  assert.equal(app.field('simulation-amount'),undefined);
  app.run("S.hide=false; S.goals[0].target=0; render()");
  assert.ok(hasText('Isi nominal target di pengaturan goal untuk memakai simulasi.'));
  app.run("S.goals[0].target=500; render()");
  assert.ok(hasText('Target sudah tercapai.'));
});
test('target bulanan dapat diambil dari simulasi dan setoran langsung memilih goal',async()=>{
  const backend=createBackend();
  backend.rows.set('a',{data:{goals:[goal('lain'),{...goal('utama'),target:10000000}],active:'utama'},updated_at:null});
  const app=await setup(backend,{identity:user('a')});
  app.button('＋ Catat setoran').onclick();
  assert.equal(app.field('gs').value,'utama');
  app.run("go('detail')");
  assert.equal(app.button('＋ Catat setoran').parent.tagName,'div');
  app.button('Rp3.000.000').onclick();
  app.button('Pakai sebagai target bulan ini').onclick();
  await app.run('writing');
  assert.equal(app.button('Target bulan ini').attributes['aria-pressed'],'true');
  const month=app.run('today.slice(0,7)');
  assert.equal(backend.rows.get('a').data.goals[1].monthlyTargets[month],3000000);
  assert.equal(backend.rows.get('a').data.goals[1].items.length,0);
  app.button('＋ Catat setoran').onclick();
  assert.equal(app.field('gs').value,'utama');
  assert.equal(app.run('mode'),'dep');
});
test('penarikan akhir mengarsipkan goal tanpa menghapus transaksi dan goal dapat dipulihkan',async()=>{
  const backend=createBackend();
  backend.rows.set('a',{data:{goals:[goal('selesai',[deposit(1000)])]},updated_at:null});
  const app=await setup(backend,{identity:user('a')});
  app.run("go('detail')");
  app.button('Tarik tabungan (goal selesai)').onclick();
  app.field('src').value='Goal selesai / waktunya ditarik';
  app.field('bk').value='BCA';
  app.field('amt').value='1000';
  app.button('Simpan').onclick();
  await app.run('writing');
  const archived=backend.rows.get('a').data.goals[0];
  assert.equal(archived.archivedAt,app.run('today'));
  assert.deepEqual(archived.items.map(item=>item.a),[1000,-1000]);
  assert.equal(app.run('activeGoals().length'),0);
  app.button('🎯 selesai · '+archived.archivedAt).onclick();
  assert.ok(find(app.nodes.view,node=>node.textContent==='Riwayat goal'));
  assert.equal(app.button('＋ Catat setoran'),undefined);
  app.button('Aktifkan kembali').onclick();
  await app.run('writing');
  assert.equal(backend.rows.get('a').data.goals[0].archivedAt,undefined);
  assert.equal(backend.rows.get('a').data.goals[0].items.length,2);
});
test('ringkasan bulanan menghitung arus kas semua goal termasuk arsip',async()=>{
  const backend=createBackend();
  const older={...deposit(999),d:'2026-11-15'};
  const withdrawn={...deposit(-200),t:'wd'};
  backend.rows.set('a',{data:{goals:[{...goal('arsip',[older,deposit(800),withdrawn]),archivedAt:'2026-12-06'}]},updated_at:null});
  const app=await setup(backend,{identity:user('a')});
  app.run("historyMonth='2026-12';go('history')");
  const summary=find(app.nodes.view,node=>node.className==='month-summary');
  assert.deepEqual(summary.children.map(metric=>metric.children[1].textContent),['Rp800','Rp200','+ Rp600']);
  app.field('history-month').value='2026-11';
  app.field('history-month').onchange();
  assert.ok(find(app.nodes.view,node=>node.textContent==='+ Rp999'));
  assert.equal(find(app.nodes.view,node=>node.textContent==='↓ Uang keluar'),undefined);
});
test('riwayat membatasi transaksi per halaman dan memfilter uang keluar',async()=>{
  const backend=createBackend();
  const items=Array.from({length:9},(_,index)=>({...deposit(100+index),d:'2026-12-01'}));
  items.push({...deposit(-75),t:'wd',d:'2026-12-20'},{...deposit(999),d:'2026-11-01'});
  backend.rows.set('a',{data:{goals:[goal('Tabungan',items)]},updated_at:null});
  const app=await setup(backend,{identity:user('a')});
  app.run("historyMonth='2026-12';go('history')");
  const hasText=label=>find(app.nodes.view,node=>node.textContent===label);
  assert.ok(hasText('1–8 dari 10 transaksi'));
  assert.ok(hasText('↓ Uang keluar'));
  assert.ok(hasText('− Rp75'));
  app.button('Berikutnya ›').onclick();
  assert.ok(hasText('9–10 dari 10 transaksi'));
  assert.equal(hasText('− Rp75'),undefined);
  app.button('Uang keluar').onclick();
  assert.ok(hasText('1–1 dari 1 transaksi'));
  assert.ok(hasText('− Rp75'));
  assert.equal(hasText('↑ Uang masuk'),undefined);
  assert.ok(backend.operations.every(operation=>operation.operation==='select'));
});
test('perbandingan konflik menampilkan kedua perubahan tanpa memodifikasi versi cloud',async()=>{
  const backend=createBackend();
  backend.rows.set('a',{data:{goals:[goal('contoh',[deposit(10)])]},updated_at:null});
  const a=await setup(backend,{identity:user('a')});
  const b=await setup(backend,{identity:user('a')});
  a.run('S.goals[0].items.push('+JSON.stringify(deposit(200))+');save()');
  await a.run('writing');
  b.run('S.goals[0].items.push('+JSON.stringify(deposit(100))+');save()');
  await b.run('writing');
  const compare=find(b.nodes['sync-actions'],node=>node.textContent==='Lihat perbedaan');
  assert.ok(compare);
  await b.run('showConflictComparison()');
  const columns=find(b.nodes['sync-comparison'],node=>node.className==='comparison-grid');
  assert.ok(find(columns.children[0],node=>node.textContent==='+ Rp100'));
  assert.ok(find(columns.children[1],node=>node.textContent==='+ Rp200'));
  assert.equal(backend.rows.get('a').data.goals[0].items.length,2);
  assert.equal(b.run('S.goals[0].items[1].a'),100);
  await b.run('reloadCloud()');
  assert.equal(b.nodes['sync-comparison'].children.length,0);
});

test('koreksi saldo mengubah nominal transaksi pada goal yang dipilih',async()=>{
  const backend=createBackend();
  const wrong={...deposit(300),d:'2025-02-01',n:'Setoran lama'};
  const other=deposit(100);
  backend.rows.set('a',{data:{goals:[goal('dana',[wrong,other]),goal('liburan',[deposit(700)])]},updated_at:null});
  const app=await setup(backend,{identity:user('a')});
  app.run("go('detail')");
  app.button('Koreksi saldo').onclick();
  assert.equal(app.button('Ubah nominal').parent.className,'history-entry');
  assert.ok(find(app.nodes.view,node=>node.textContent==='1–2 dari 2 transaksi'));
  const open=()=>find(app.nodes.view,node=>node.className==='history-entry'&&
    find(node,child=>child.textContent?.includes('Setoran lama')));
  find(open(),node=>node.textContent==='Ubah nominal').onclick();
  assert.equal(app.field('amt').value,'300');
  app.button('Batal').onclick();
  assert.ok(backend.operations.every(operation=>operation.operation==='select'));
  find(open(),node=>node.textContent==='Ubah nominal').onclick();
  app.field('amt').value='500';
  app.button('Simpan').onclick();
  await app.run('writing');
  const [updated,untouched]=backend.rows.get('a').data.goals;
  assert.equal(updated.target,1000);
  assert.deepEqual(updated.items,[{...wrong,a:500},other]);
  assert.deepEqual(untouched.items,[deposit(700)]);
  assert.ok(find(app.nodes.view,node=>node.className==='big'&&node.textContent==='Rp600'));
});

test('ubah target langsung dari detail tanpa mengubah saldo atau riwayat',async()=>{
  const backend=createBackend();
  const items=[deposit(500)];
  const original={...goal('dana',items),target:100000};
  backend.rows.set('a',{data:{goals:[original]},updated_at:null});
  const app=await setup(backend,{identity:user('a')});
  app.run("go('detail')");
  const edit=app.button('Ubah target goal');
  assert.equal(edit.parent,app.button('Arsipkan goal').parent);
  edit.onclick();
  assert.equal(app.field('ft').value,'100.000');
  app.field('ft').value='200000';
  app.button('Batal').onclick();
  assert.ok(backend.operations.every(operation=>operation.operation==='select'));

  app.button('Ubah target goal').onclick();
  assert.equal(app.field('ft').value,'100.000');
  app.field('ft').value='250000';
  app.field('ft').oninput();
  assert.equal(app.field('ft').value,'250.000');
  app.button('Simpan perubahan').onclick();
  await app.run('writing');
  assert.deepEqual(backend.rows.get('a').data.goals[0].items,items);
  assert.equal(backend.rows.get('a').data.goals[0].target,250000);
  assert.ok(find(app.nodes.view,node=>node.textContent==='dari Rp250.000'));
  assert.ok(find(app.nodes.view,node=>node.textContent==='Rp500'));
});

test('tombol arsip ada di luar Pilihan goal dan mempertahankan riwayat',async()=>{
  const backend=createBackend();
  const items=[deposit(500)];
  backend.rows.set('a',{data:{goals:[goal('dana',items)]},updated_at:null});
  const app=await setup(backend,{identity:user('a')});
  app.run("go('detail')");
  const archive=app.button('Arsipkan goal');
  assert.equal(archive.parent,app.button('＋ Catat setoran').parent);
  archive.onclick();
  await app.run('writing');
  const archived=backend.rows.get('a').data.goals[0];
  assert.equal(archived.archivedAt,app.run('today'));
  assert.deepEqual(archived.items,items);
  app.button('🎯 dana · '+archived.archivedAt).onclick();
  assert.ok(find(app.nodes.view,node=>node.textContent==='Riwayat goal'));
  assert.ok(find(app.nodes.view,node=>node.textContent==='+ Rp500'));
});

test('latar animasi hanya muncul pada pemilih Goal baru dan tidak mengganggu pilihan goal',async()=>{
  const app=await setup(undefined,{identity:user('a')});
  const backdrop=()=>find(app.nodes.view,node=>node.className==='goal-motion');
  assert.equal(backdrop(),undefined);
  app.run("go('new')");
  assert.equal(backdrop().ariaHidden,'true');
  const icons=backdrop().children;
  assert.equal(icons.length,16);
  assert.equal(new Set(icons.map(icon=>icon.textContent)).size,16);
  assert.ok(icons.every(icon=>[icon.style.left,icon.style.top].every(position=>parseFloat(position)>=3&&parseFloat(position)<=97)));
  assert.ok(icons.some(icon=>icon.className.includes('goal-motion-icon-under')));
  assert.ok(icons.some(icon=>parseFloat(icon.style.left)<10));
  assert.ok(icons.some(icon=>parseFloat(icon.style.left)>90));
  assert.ok(find(app.nodes.view,node=>node.className==='goal-motion-control'));
  const grid=find(app.nodes.view,node=>node.className==='grid');
  const option=find(grid,node=>node.tagName==='button'&&node.children.includes('Mobil'));
  option.onclick();
  assert.equal(app.run('draft.name'),'Mobil');
  assert.equal(backdrop(),undefined);
});

test('tautan langsung Goal baru membuka pemilih setelah sesi siap',async()=>{
  const url='https://milestone-seven-sage.vercel.app/?view=new';
  const app=await setup(undefined,{identity:user('a'),url});
  assert.equal(app.run('view'),'new');
  assert.ok(find(app.nodes.view,node=>node.textContent==='Mau nabung untuk apa?'));
  const guest=await setup(undefined,{url});
  assert.ok(guest.button('Masuk dengan Google'));
  assert.equal(find(guest.nodes.view,node=>node.className==='goal-motion'),undefined);
});
