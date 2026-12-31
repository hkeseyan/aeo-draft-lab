import assert from 'node:assert/strict';
import worker from '../worker.js';

class MemoryKv {
  constructor(entries={}) { this.data=new Map(Object.entries(entries)); }
  async get(key, options) {
    const v=this.data.get(key); if(v==null)return null;
    return options&&options.type==='json'?JSON.parse(v):v;
  }
  async put(key,value){this.data.set(key,String(value));}
  async delete(key){this.data.delete(key);}
  async list({prefix=''}={}){return {keys:[...this.data.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))};}
}

const oldGrant={access_token:'old',refresh_token:'old-refresh',expires_at:Date.now()+3600000,connected_at:Date.now()-1000,client_id:'old-client'};
const kv=new MemoryKv({'yahooAuth:default':JSON.stringify(oldGrant)});
const env={MOCKS:kv,YAHOO_CLIENT_ID:'new-client',YAHOO_CLIENT_SECRET:'new-secret'};

let response=await worker.fetch(new Request('https://draft.test/api/yahoo/status'),env,{});
assert.equal(response.status,200);
let body=await response.json();
assert.equal(body.connected,false);
assert.equal(body.stale_grant,true);

response=await worker.fetch(new Request('https://draft.test/api/yahoo/leagues?game=nhl'),env,{});
assert.equal(response.status,401,'stale grant should be invalidated before a Yahoo API call');
assert.equal(kv.data.has('yahooAuth:default'),false,'stale client-bound grant should be removed');

console.log('Yahoo OAuth client-binding tests passed.');

// The connection is only saved for a sign-in that this browser's admin started.
const oldFetch=globalThis.fetch;
let exchanges=0;
globalThis.fetch=async()=>{exchanges++;return new Response(JSON.stringify({access_token:'new',refresh_token:'r',expires_in:3600}));};
const get=(path,cookie,e=env)=>worker.fetch(new Request('https://draft.test'+path,cookie?{headers:{Cookie:cookie}}:{}),e,{});
try{
  response=await get('/auth/yahoo/start');
  assert.equal(response.status,302);
  const state=new URL(response.headers.get('location')).searchParams.get('state');
  const setCookie=response.headers.get('set-cookie');
  assert.match(setCookie,/^aeo_yahoo_oauth_state=.*HttpOnly; Secure; SameSite=Lax/);
  const cookie=setCookie.split(';')[0];
  for(const [path,sent] of [['/auth/yahoo/callback?code=c',cookie],['/auth/yahoo/callback?code=c&state='+state,null],['/auth/yahoo/callback?code=c&state=other',cookie]]){
    assert.equal((await get(path,sent)).status,403,path);
  }
  const accounts={...env,GOOGLE_CLIENT_ID:'g',GOOGLE_CLIENT_SECRET:'s'};
  assert.equal((await get('/auth/yahoo/callback?code=c&state='+state,cookie,accounts)).status,403,'signed out');
  assert.equal(exchanges,0);
  assert.equal(kv.data.has('yahooAuth:default'),false);

  response=await get('/auth/yahoo/callback?code=c&state='+state,cookie);
  assert.equal(response.status,200,await response.clone().text());
  assert.match(response.headers.get('set-cookie'),/aeo_yahoo_oauth_state=;.*Max-Age=0/);
  assert.equal(JSON.parse(kv.data.get('yahooAuth:default')).access_token,'new');
}finally{globalThis.fetch=oldFetch;}
console.log('Yahoo sign-in state tests passed.');
