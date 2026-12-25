import {cues} from './cues.js'

// Encoders/decoders disagree about leading padding. The first half-millisecond
// pulse is at 40 ms in both files and is outside every playable region.
export function syncOffset(buffer){
  const pcm=buffer.getChannelData(0)
  const limit=Math.min(pcm.length,Math.floor(buffer.sampleRate*.12))
  for(let i=0;i<limit;i++){
    if(Math.abs(pcm[i])>.3)return i/buffer.sampleRate-.04
  }
  throw new Error('Missing audio sync pulse')
}

async function decode(ctx,data,regions){
  const binary=atob(data)
  const bytes=new Uint8Array(binary.length)
  for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i)
  const buffer=await ctx.decodeAudioData(bytes.buffer)
  const shift=syncOffset(buffer),bank={}
  for(const [name,[start,duration]] of Object.entries(regions)){
    const offset=start+shift
    if(offset<0||offset+duration>buffer.duration)throw new Error('Truncated audio bank')
    bank[name]={buffer,offset,duration}
  }
  return bank
}

export function loadBanks(ctx){
  if(typeof UPDRAFT_EFFECTS==='undefined'||!ctx.decodeAudioData)return
  return {
    effects:decode(ctx,UPDRAFT_EFFECTS,cues),
    score:decode(ctx,UPDRAFT_SCORE,{pursuit:[.14,48]})
  }
}

export function gain(ctx,bus,value=0){
  const node=ctx.createGain()
  node.gain.value=value
  node.connect(bus)
  return node
}

export function loop(ctx,clip,bus,when,phase=0){
  const src=ctx.createBufferSource(),amp=gain(ctx,bus)
  src.buffer=clip.buffer
  src.loop=true
  src.loopStart=clip.offset
  src.loopEnd=clip.offset+clip.duration
  src.connect(amp)
  src.start(when,clip.offset+phase)
  return {src,amp}
}
