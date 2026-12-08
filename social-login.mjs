import {randomBytes} from 'node:crypto';

const platforms = {
  wechat: {prefix:'WECHAT', authorize:'https://open.weixin.qq.com/connect/qrconnect', token:'https://api.weixin.qq.com/sns/oauth2/access_token', scope:'snsapi_login'},
  qq: {prefix:'QQ', authorize:'https://graph.qq.com/oauth2.0/authorize', token:'https://graph.qq.com/oauth2.0/token', scope:'get_user_info'}
};
const pending = new Map();
const nonce = () => randomBytes(32).toString('hex');
const stateCookie = '__Host-bezalel-state';
const cookieFlags = '; Secure; HttpOnly; SameSite=Lax; Path=/';
function config(platform, host){
  const origin=process.env.BEZALEL_PUBLIC_ORIGIN;
  const id=process.env[platform.prefix+'_APP_ID'];
  const secret=process.env[platform.prefix+'_APP_SECRET'];
  if(!origin || !id || !secret)return null;
  const url=new URL(origin);
  return url.protocol==='https:' && url.host===host ? {origin:url.origin,id,secret} : null;
}
async function json(endpoint,params){
  const url=new URL(endpoint);
  url.search=new URLSearchParams(params);
  const response=await fetch(url,{signal:AbortSignal.timeout(12000),redirect:'error'});
  if(!response.ok)throw Error();
  return response.json();
}
export function socialLogin(db, digest){
  db.exec('CREATE TABLE IF NOT EXISTS social_accounts(provider TEXT, app TEXT, subject TEXT, user TEXT, PRIMARY KEY(provider,app,subject))');
  return async function handle(req,res,url){
    const [, , ,provider,action]=url.pathname.split('/');
    const end=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
    if(req.method!=='GET')return end(405,{error:'请求方式错误'});
    if(provider==='providers')return end(200,Object.fromEntries(Object.entries(platforms).map(([key,p])=>[key,!!config(p,req.headers.host)])));
    const platform=Object.hasOwn(platforms,provider)&&platforms[provider];
    const settings=platform&&config(platform,req.headers.host);
    if(!settings)return end(503,{error:'当前地址尚未开通此登录方式'});
    const redirect=settings.origin+'/api/social/'+provider+'/callback';
    const isWechat=provider==='wechat';
    const appKey=isWechat?'appid':'client_id';
    const go=(location,cookies)=>{res.writeHead(303,{Location:location,'Set-Cookie':cookies,'Referrer-Policy':'no-referrer','Cache-Control':'no-store'});res.end()};
    if(action==='start'){
      for(const [key,item] of pending)if(item.until<Date.now())pending.delete(key);
      const state=nonce();
      pending.set(state,{provider,until:Date.now()+600000,page:url.searchParams.get('mobile')==='1'?'/index.html':'/desktop.html'});
      const target=new URL(platform.authorize);
      target.search=new URLSearchParams({[appKey]:settings.id,redirect_uri:redirect,response_type:'code',scope:platform.scope,state});
      if(isWechat)target.hash='wechat_redirect';
      return go(target.href,stateCookie+'='+state+cookieFlags+'; Max-Age=600');
    }
    if(action!=='callback')return end(404,{error:'找不到登录入口'});
    const state=url.searchParams.get('state');
    const attempt=pending.get(state);
    if(!attempt || attempt.provider!==provider || attempt.until<Date.now() || !req.headers.cookie?.split('; ').includes(stateCookie+'='+state))return end(400,{error:'登录请求已过期，请返回工作室重试'});
    pending.delete(state);
    const clear=stateCookie+'='+cookieFlags+'; Max-Age=0';
    try{
      const code=url.searchParams.get('code');
      if(!code)throw Error();
      const token=await json(platform.token,{[appKey]:settings.id,[isWechat?'secret':'client_secret']:settings.secret,code,grant_type:'authorization_code',...(isWechat?{}:{redirect_uri:redirect,fmt:'json'})});
      if(!token.access_token)throw Error();
      const identity=isWechat?token:await json('https://graph.qq.com/oauth2.0/me',{access_token:token.access_token,fmt:'json'});
      if(typeof identity.openid!=='string'||!identity.openid||(!isWechat&&String(identity.client_id)!==settings.id))throw Error();
      db.exec('BEGIN IMMEDIATE');
      const session=nonce();
      try{
        const args=[provider,settings.id,identity.openid];
        let account=db.prepare('SELECT user FROM social_accounts WHERE provider=? AND app=? AND subject=?').get(...args);
        if(!account){
          const existingOwner=db.prepare('SELECT id FROM users ORDER BY rowid ASC LIMIT 1').get();
          if(existingOwner)throw Error('owner_only');
          account={user:nonce()};
          db.prepare('INSERT INTO users(id,name) VALUES(?,?)').run(account.user,'我的工作室');
          db.prepare('INSERT INTO social_accounts VALUES(?,?,?,?)').run(...args,account.user);
        }
        db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(session),account.user,Date.now()+604800000);
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error}
      return go(attempt.page,[clear,'studio='+session+cookieFlags+'; Max-Age=604800']);
    }catch{return go(attempt.page+'?login=retry',clear)}
  };
}
