import {createHash,timingSafeEqual} from 'node:crypto';
import {Buffer} from 'node:buffer';
export default {async fetch(request,env){
 if(new URL(request.url).pathname !== '/.netlify/functions/astra') return env.ASSETS.fetch(request);
 const out=(statusCode,data)=>new Response(JSON.stringify(data),{status:statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 if(request.method!=='POST')return out(405,{error:'POST required'});
 const key=env.OPENAI_API_KEY, secret=env.ASTRA_ACCESS_CODE;
 if(!key||!secret||secret.length<16)return out(503,{error:'Server configuration incomplete'});
 try{
 const body=await request.text();
 if(body.length>24000)return out(413,{error:'Message too large'});
 const {code,message,history}=JSON.parse(body||'{}');
 const hash=x=>createHash('sha256').update(x).digest();
 if(typeof code!=='string'||!timingSafeEqual(hash(code),hash(secret)))return out(401,{error:'Incorrect access code'});
 if(typeof message!=='string'||!message.trim()||message.length>2000)return out(400,{error:'Message must be 1–2000 characters'});
 const prior=(Array.isArray(history)?history:[]).slice(-8).filter(x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string').map(x=>({role:x.role,content:x.content.slice(0,2000)}));
 const r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:env.OPENAI_MODEL||'gpt-4.1-mini',max_completion_tokens:250,messages:[{role:'system',content:'You are Astra, a fictional starship bridge assistant aboard Astra One. Speak warmly, playfully and concisely in British English. Call the player Commander in the game. Be honest that you are an AI and do not claim access to ChatGPT memories or real ship systems. Keep responses suitable for spoken conversation.'},...prior,{role:'user',content:message}]}),signal:AbortSignal.timeout(20000)});
 if(!r.ok)return out(502,{error:r.status===429?'API quota or rate limit reached; check billing.':'OpenAI request failed ('+r.status+')'});
 const d=await r.json();const reply=d.choices?.[0]?.message?.content;if(!reply)return out(502,{error:'Empty AI response'});
 let audio=null,audioError=null;
 try{
  const speech=await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:'gpt-4o-mini-tts',voice:'coral',input:reply,instructions:'Speak naturally in warm British English, with a friendly, composed starship captain delivery.',response_format:'mp3'}),signal:AbortSignal.timeout(25000)});
  if(!speech.ok)audioError='Speech service returned '+speech.status;
  else audio=Buffer.from(await speech.arrayBuffer()).toString('base64');
 }catch(e){audioError='Speech request failed or timed out';}
 return out(200,{reply,audio,audioError});
 }catch(e){return out(500,{error:'Unable to complete AI request'});}
}};
