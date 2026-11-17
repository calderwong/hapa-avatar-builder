import {readFile,writeFile} from 'node:fs/promises';

export function createZonos3Provider(config={},fetchImpl=fetch){
  const model='Zyphra/ZONOS3-Mini';
  async function headers(){
    if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(config.url||''))throw Error('Configure a local Zonos3 Mini service URL.');
    if(!config.tokenFile)throw Error('Configure the private Zonos3 service credential file.');
    const token=(await readFile(config.tokenFile,'utf8')).trim();if(token.length<24)throw Error('Zonos3 credential is missing.');
    return {'Content-Type':'application/json',Authorization:`Bearer ${token}`};
  }
  async function status(){
    try{const response=await fetchImpl(config.url+'/v2/capabilities',{headers:await headers(),redirect:'error',signal:AbortSignal.timeout(1500)});if(!response.ok)throw Error(`Zonos3 returned ${response.status}`);const capabilities=await response.json();return {id:'zonos3-mini',ready:true,label:'Zonos3 Mini · local voice cloning',model,tts:true,fullDuplex:false,streaming:true,capabilities,downloads:false};}
    catch(e){return {id:'zonos3-mini',ready:false,label:'Zonos3 Mini · local voice cloning',model,tts:true,fullDuplex:false,downloads:false,error:e.code==='ENOENT'?'Zonos3 service is not configured.':e.message};}
  }
  return {status,async generate({text,reference,output,signal,options={}}){
    const allowed=new Set(['language','seed','controls','control_spans','speaker_mode','accent','accent_strength']);
    if(!options||typeof options!=='object'||Object.keys(options).some(k=>!allowed.has(k)))throw Error('Unsupported Zonos3 generation control.');
    const bytes=await readFile(reference);if(bytes.length>15*1024*1024)throw Error('Voice reference exceeds 15 MiB.');
    const response=await fetchImpl(config.url+'/v2/generate',{method:'POST',redirect:'error',headers:await headers(),body:JSON.stringify({text,speaker_audio_base64:bytes.toString('base64'),speaker_mode:'embedding',language:'en_us',...options,stream:false,format:'wav',max_tokens:450}),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(180000)]):AbortSignal.timeout(180000)});
    if(!response.ok)throw Error(`Zonos3 generation failed (${response.status}): ${(await response.text()).slice(0,400)}`);
    const chunks=[];let size=0;
    for await(const chunk of response.body){size+=chunk.length;if(size>24*1024*1024)throw Error('Zonos3 audio exceeded the 24 MiB output bound.');chunks.push(chunk);}
    const wav=Buffer.concat(chunks);if(wav.length<44||wav.toString('ascii',0,4)!=='RIFF'||wav.toString('ascii',8,12)!=='WAVE')throw Error('Zonos3 did not return WAV audio.');
    await writeFile(output,wav,{mode:0o600});
    return {provider:'zonos3-mini',model,synthetic:true,seed:response.headers.get('x-seed'),decoder:response.headers.get('x-decoder'),controls:options,streaming:false};
  }};
}
