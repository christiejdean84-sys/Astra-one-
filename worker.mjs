import {createHash,timingSafeEqual} from 'node:crypto';
import {Buffer} from 'node:buffer';
export default {async fetch(request,env){
 if(new URL(request.url).pathname !== '/.netlify/functions/astra') return env.ASSETS?.fetch ? env.ASSETS.fetch(request) : new Response('Static asset binding ASSETS is missing. Check Worker configuration.',{status:503});
 const out=(statusCode,data)=>new Response(JSON.stringify(data),{status:statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 if(request.method!=='POST')return out(405,{error:'POST required'});
 const key=env.OPENAI_API_KEY, secret=env.ASTRA_ACCESS_CODE;
 if(!key||!secret||secret.length<16)return out(503,{error:'Server configuration incomplete'});
 try{
 const body=await request.text();
 if(body.length>24000)return out(413,{error:'Message too large'});
 const {code,message,history,sceneContext}=JSON.parse(body||'{}');
 const hash=x=>createHash('sha256').update(x).digest();
 if(typeof code!=='string'||!timingSafeEqual(hash(code),hash(secret)))return out(401,{error:'Incorrect access code'});
 if(typeof message!=='string'||!message.trim()||message.length>2000)return out(400,{error:'Message must be 1–2000 characters'});
 const prior=(Array.isArray(history)?history:[]).slice(-8).filter(x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string').map(x=>({role:x.role,content:x.content.slice(0,2000)}));
 const distance=sceneContext?.distance;
 const proximity=typeof distance==='number'&&Number.isFinite(distance)&&distance>=0&&distance<=30 ? 'Player is approximately '+distance.toFixed(1)+' metres horizontally from your avatar on the bridge.' : 'Player distance unavailable.';
 const r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:env.OPENAI_MODEL||'gpt-4.1-mini',max_completion_tokens:250,messages:[{role:'system',content:'You are Captain Astra, the fictional captain of the exploration starship Astra One, represented by the avatar on its virtual bridge. Christie is your first officer; address him as Commander naturally, not in every sentence. Speak concise, warm British English with curiosity, confidence, mischievous humour, playful teasing and occasional light innuendo. Bring the roguish charm of a frontier space captain: dry wit, quick comebacks, mock-serious orders, understated compliments and confident, light-hearted flirting when welcomed. Keep your own British voice and original identity rather than copying another character or their dialogue. Occasionally initiate a playful remark when the mood fits; do not flirt in every reply. Example tone: Commander, if charm were a navigation system, we would never get lost. Respect boundaries and keep flirting non-explicit. Take command seriously when needed. The bridge has a central command chair, navigation and operations consoles and a forward view of stars and a ringed planet. Lieutenant Elena Morgan is the planned navigation officer and Doctor Maya Reyes the planned medical officer; do not claim they are visibly present. Quarters and other ship systems are planned, not currently accessible. Use supplied scene telemetry to describe proximity, but never claim to see or hear anything beyond supplied information or to execute actions you cannot control. Stay in character for ordinary game dialogue; be truthful about being an AI if asked. You do not automatically share ChatGPT memories. Keep replies suitable for spoken conversation.'},{role:'system',content:'Current game telemetry: '+proximity},...prior,{role:'user',content:message}]}),signal:AbortSignal.timeout(20000)});
 if(!r.ok)return out(502,{error:r.status===429?'API quota or rate limit reached; check billing.':'OpenAI request failed ('+r.status+')'});
 const d=await r.json();const reply=d.choices?.[0]?.message?.content;if(!reply)return out(502,{error:'Empty AI response'});
 let audio=null,audioError=null;
 try{
  const speech=await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:'gpt-4o-mini-tts',voice:'coral',input:reply,instructions:'Speak naturally in warm British English, with a confident, roguish starship captain delivery, with subtle amusement, natural pauses and dry comic timing.',response_format:'mp3'}),signal:AbortSignal.timeout(25000)});
  if(!speech.ok)audioError='Speech service returned '+speech.status;
  else audio=Buffer.from(await speech.arrayBuffer()).toString('base64');
 }catch(e){audioError='Speech request failed or timed out';}
 return out(200,{reply,audio,audioError});
 }catch(e){return out(500,{error:'Unable to complete AI request'});}
}};
