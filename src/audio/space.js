import {v,clamp} from '../math.js'
import {gain} from './bank.js'

const directions=[v(1),v(-1),v(0,0,1),v(0,0,-1),v(0,1,0)]
const ear=v(),ray=v()

// Pan in the pilot's frame. The head shadow behind the listener and the
// high-frequency loss through buildings are independent of distance rolloff.
export function locate(f,pos,height,range){
  ear.copy(f.pos).y+=1.5
  ray.subVectors(pos,ear).y+=height
  const distance=ray.length()
  ray.multiplyScalar(1/Math.max(1,distance))
  const pan=clamp(ray.dot(f.right),-1,1)
  const behind=f.forward?clamp(-ray.dot(f.forward)):0
  const d=clamp(distance/range)
  const blocked=d<1&&distance>1&&f.world?.cast(ear,ray,distance,null,-.08)<distance-.4
  const level=(1-d)**1.35*(blocked?.37:1)
  const cutoff=blocked?830:Math.max(1200,17500*(1-.88*d)**2*(1-.65*behind))
  return {pan,level,cutoff,send:blocked?.75:.14+.38*d}
}

// A single set of early reflections and a damped tail serve all voices.
// Walls and overhead arches raise the return. Open sky leaves just a trace.
export class Reflections {
  nextProbe=0
  constructor(c,out){
    this.input=c.createBiquadFilter()
    this.input.frequency.value=4100
    this.output=gain(c,out,.1)
    for(const [time,side] of [[.053,-.8],[.089,.8]]){
      const tap=c.createDelay(.12),pan=c.createStereoPanner()
      tap.delayTime.value=time
      pan.pan.value=side
      this.input.connect(tap).connect(pan).connect(this.output)
      const tail=c.createBiquadFilter()
      tail.frequency.value=2200
      tap.connect(tail).connect(gain(c,tap,.32))
    }
  }
  update(f,now){
    if(now<this.nextProbe||!f.world)return
    this.nextProbe=now+.22
    ear.copy(f.pos).y+=1.5
    let walls=0
    for(const dir of directions)walls+=1-f.world.cast(ear,dir,24)/24
    this.output.gain.setTargetAtTime(.075+.38*clamp(walls/2.8),now,.24)
  }
}
