export class UserError extends Error {}
const fail = message => { throw new UserError(message) }
const stopIfCanceled = signal => signal.throwIfAborted()
const formats = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
const canvasBlob = (canvas, type, quality) => new Promise((resolve, reject) =>
  canvas.toBlob(blob => blob ? resolve(blob) : reject(new UserError('This image is too large for your browser. Try a smaller image.')), type, quality))

// Read chunk headers only. Canvas silently drops frames from animated images.
async function checkStill(file) {
  const bytes = new Uint8Array(await file.slice(0,32).arrayBuffer())
  const text = b => String.fromCharCode(...b)
  if (bytes[0] === 255 && bytes[1] === 216) return 'jpg'
  if (text(bytes.slice(8,12)) === 'WEBP') {
    if (text(bytes.slice(12,16)) === 'VP8X' && (bytes[20] & 2)) fail('Animated WebP is not supported. Choose a still image or video.')
    return 'webp'
  }
  if (text(bytes.slice(1,4)) === 'PNG') {
    let pos=8
    while (pos+8 <= file.size) {
      const head = await file.slice(pos,pos+8).arrayBuffer()
      const tag = text(new Uint8Array(head,4))
      if (tag === 'acTL') fail('Animated PNG is not supported. Choose a still image or video.')
      if (tag === 'IDAT') return 'png'
      pos += 12 + new DataView(head).getUint32(0)
    }
  }
  fail('Choose a JPG, PNG or WebP image.')
}
export async function inspect(file, kind, url) {
  if (kind === 'image') {
    const ext=await checkStill(file)
    const image=new Image()
    image.src=url
    await image.decode()
    return {image,ext,width:image.naturalWidth,height:image.naturalHeight}
  }
  const M=await import('./mediabunny.min.mjs')
  const input=new M.Input({formats:[M.MP4,M.QTFF,M.WEBM],source:new M.BlobSource(file)})
  try {
    const video=await input.getPrimaryVideoTrack(), audio=await input.getPrimaryAudioTrack()
    if (!video) fail('No video track found. Choose a video with a picture.')
    const duration=await input.computeDuration([video,...(audio?[audio]:[])])
    if (!Number.isFinite(duration) || duration<=0) fail('Could not read the video length. Try another file.')
    return {M,input,video,audio,duration,width:await video.getDisplayWidth(),height:await video.getDisplayHeight()}
  } catch(e) {input.dispose();throw e}
}

export async function compressImage(info, limit, format, signal, progress) {
  const auto=format==='auto'
  let ext=auto ? (info.ext==='jpg'?'jpg':'webp') : format
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d')
  let scale=Math.min(1, 16000/Math.max(info.width,info.height), Math.sqrt(32000000/(info.width*info.height)))
  let count=0
  const encode=async quality=>{
    stopIfCanceled(signal)
    progress('Optimizing image',1-0.93**(++count))
    const blob=await canvasBlob(canvas,formats[ext],quality/100)
    stopIfCanceled(signal)
    if (blob.type!==formats[ext]) {
      if (auto && blob.type==='image/png') ext='png'
      else fail('Your browser cannot export this format. Try Auto or JPG.')
    }
    return blob
  }
  try {
    // Prefer original dimensions. Resize only after the quality floor fails.
    for(let pass=0;pass<20;pass++){
      canvas.width=Math.max(1,Math.round(info.width*scale))
      canvas.height=Math.max(1,Math.round(info.height*scale))
      const {width,height}=canvas
      ctx.imageSmoothingEnabled=true
      ctx.imageSmoothingQuality='high'
      if(ext==='jpg'){ctx.fillStyle='white';ctx.fillRect(0,0,width,height)}
      ctx.drawImage(info.image,0,0,width,height)
      let low=Math.max(width,height)<=64 ? 5 : 52
      let high=96
      let candidate=await encode(low)
      if(candidate.size<=limit) {
        if(ext!=='png'){
          while(low<high){
            const q=Math.ceil((low+high)/2)
            const trial=await encode(q)
            if(trial.size<=limit){candidate=trial;low=q}
            else high=q-1
          }
        }
        return {blob:candidate,ext,width,height}
      }
      if(width===1 && height===1) break
      scale*=Math.min(.89,Math.max(.1,Math.sqrt(limit/candidate.size)*.95))
    }
    fail('This target is too small for the selected format. Increase the size or try WebP.')
  } finally {canvas.width=canvas.height=0}
}

let aacRegistered=false
async function encodeVideo(info,limit,ext,mute,signal,progress){
  const {M,input,video,audio,duration}=info
  const keepAudio=audio&&!mute
  const mp4=ext==='mp4'
  const codec=mp4?'avc':'vp9'
  const audioCodec=mp4?'aac':'opus'
  const totalRate=Math.floor((limit-1200)*8/duration)
  if(totalRate<(keepAudio?46000:21500)) fail('This size is too small for the full video. Increase the limit'+(keepAudio?' or remove audio.':'.'))
  if (keepAudio && mp4 && !aacRegistered && !await M.canEncodeAudio('aac')) {
    const {registerAacEncoder}=await import('./aac.mjs')
    registerAacEncoder()
    aacRegistered=true
  }
  const channels=keepAudio?await audio.getNumberOfChannels():0
  const stats=await video.computePacketStats(90)
  let rate=Math.min(totalRate*.955, 45000000)
  for(let pass=0;pass<5;pass++){
    stopIfCanceled(signal)
    const audioRate=keepAudio?Math.max(16000,Math.min(128000,Math.floor(rate*.14))):0
    const bitrate=Math.floor(rate-audioRate)
    if (bitrate<12000) break
    const fps=bitrate<80000?12:bitrate<250000?18:bitrate<700000?24:30
    const sourceFPS=stats.averagePacketRate || 30
    const area=bitrate/(Math.min(Math.max(1,sourceFPS),fps)*(mp4?.085:.069))
    const scale=Math.min(1,1920/Math.max(info.width,info.height),Math.sqrt(area/(info.width*info.height)))
    const even=n=>Math.max(2,Math.round(n*scale/2)*2)
    const width=even(info.width),height=even(info.height)
    const videoOptions={codec,width,height,fit:'contain',bitrate,forceTranscode:true,allowTransformationMetadata:false}
    if (sourceFPS>fps*1.01) videoOptions.frameRate=fps
    const audioOptions=keepAudio ? {codec:audioCodec,bitrate:audioRate,forceTranscode:true,sampleRate:48000,numberOfChannels:audioRate<53000?1:Math.min(channels,2)} : {discard:true}
    if(!await M.canEncodeVideo(codec,{width,height,bitrate})) fail('Your browser cannot encode '+ext.toUpperCase()+' here. Try another output format or use a recent Chrome browser.')
    const target=new M.BufferTarget()
    const output=new M.Output({format:mp4?new M.Mp4OutputFormat():new M.WebMOutputFormat(),target})
    const conversion=await M.Conversion.init({input,output,tracks:'primary',video:videoOptions,audio:audioOptions,tags:{},showWarnings:false})
    if(!conversion.isValid || !conversion.utilizedTracks.includes(video) || (keepAudio && !conversion.utilizedTracks.includes(audio))) {
      fail('The selected tracks cannot be encoded in '+ext.toUpperCase()+'. Try a different output format.')
    }
    stopIfCanceled(signal)
    const cancel=()=>conversion.cancel().catch(()=>{})
    signal.addEventListener('abort',cancel,{once:true})
    conversion.onProgress=p=>progress(pass?'Refining size · pass '+(pass+1):'Compressing '+ext.toUpperCase(),p)
    try {await conversion.execute()} finally {signal.removeEventListener('abort',cancel)}
    stopIfCanceled(signal)
    const size=target.buffer.byteLength
    if(!size) fail('The video encoder produced no output. Try another format.')
    if(size<=limit) return {blob:new Blob([target.buffer],{type:'video/'+ext}),ext,width,height}
    // Account for actual codec overshoot and container overhead on each retry.
    rate*=Math.min(.86,limit/size*.92)
  }
  fail('The video still exceeds this limit. Choose a larger target size or try another format.')
}
export async function compressVideo(info,limit,format,mute,signal,progress){
  if(!globalThis.VideoEncoder || !await info.video.canDecode()) fail('This browser cannot process this video codec. Try a recent Chrome browser or an H.264 file.')
  if(info.audio&&!mute&&!await info.audio.canDecode()) fail('This browser cannot decode the audio. Select Remove audio or try another browser.')
  for(const ext of format==='auto'?['mp4','webm']:[format]){
    try {
      return await encodeVideo(info,limit,ext,mute,signal,progress)
    } catch(error) {
      stopIfCanceled(signal)
      if(format!=='auto'||ext==='webm'||error.message.startsWith('This size is too small')) throw error
      progress('Trying WebM',0)
    }
  }
}
