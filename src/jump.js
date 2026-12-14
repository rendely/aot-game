import {clamp,v} from './math.js'

const LEAP=32, WALL_LEAP=34, PUSH_OFF=13
const CARRY=.28, FADE=.12
export const JUMP_BUFFER=.18
export const DEFAULT_JUMP_BIAS=70

// Save velocity before the slide brake or wall brace takes it away. A prompt
// jump gets the whole approach, then the bonus fades as the pilot settles.
export class SurfaceJump {
  approach=v()
  normal=v()
  constructor(){this.reset()}
  reset(){
    this.wall=null
    this.carry=this.rise=this.pulse=0
    this.approach.set(0,0,0)
    this.normal.set(0,0,0)
  }
  tick(dt,gravity){
    this.carry=Math.max(0,this.carry-dt)
    this.rise=Math.max(0,this.rise-gravity*dt)
    this.pulse=Math.max(0,this.pulse-dt*2.8)
  }
  land(f){
    this.rise=this.pulse=0
    // When a corner and the floor coincide keep the wall normal and its
    // incoming velocity. A wall jump still needs to push clear of the face.
    if(f.nearWall>0)return
    this.wall=null
    this.approach.copy(f.velocity)
    this.carry=CARRY
  }
  touchWall(f,wall,nx,nz){
    if(!f.nearWall||this.wall!==wall||this.normal.x!==nx||this.normal.z!==nz){
      this.approach.copy(f.velocity)
      this.normal.set(nx,0,nz)
      this.wall=wall
      this.carry=CARRY
    }
    f.nearWall=.14
  }
  takeOff(f){
    if(f.jump<=0)return false
    const wall=this.wall&&(f.nearWall>0||f.wallHook)
    if(!wall&&!f.grounded&&f.coyote<=0)return false
    const u=f.velocity, incoming=this.approach
    const carry=clamp(this.carry/FADE)
    // Never let a saved landing slow down a faster run. A late wall kick
    // still gets its own outward impulse after the stored speed has expired.
    if((wall||!this.wall)&&Math.hypot(incoming.x,incoming.z)*carry>Math.hypot(u.x,u.z)){
      u.x=incoming.x*carry
      u.z=incoming.z*carry
    }
    const direction=f.moveDirection()
    if(wall){
      // Reflect only the inward component. Preserve the tangent so a graze
      // launches along the street and a head-on catch rebounds away.
      const n=this.normal, into=u.dot(n)
      u.addScaledVector(n,Math.max(PUSH_OFF,Math.abs(into))-into)
      // Don't let steering back into the wall cancel the rebound.
      direction.addScaledVector(n,-Math.min(0,direction.dot(n)))
      for(const h of f.hooks){
        if(!h.active||(!h.pinned&&h.object!==this.wall))continue
        f.detach(h)
        h.blocked=h.held
      }
    }
    // Split only the new impulse. Normalizing keeps its strength constant
    // across ratios and makes a neutral jump entirely vertical.
    const bias=f.settings.jumpBias??DEFAULT_JUMP_BIAS
    direction.multiplyScalar(bias).setY(100-bias).setLength(wall?WALL_LEAP:LEAP)
    u.x+=direction.x
    u.z+=direction.z
    u.y=Math.max(u.y,direction.y)
    this.rise=direction.y
    this.pulse=1
    this.wall=null
    this.carry=0
    f.coyote=f.jump=f.nearWall=f.slideBrake=f.landing=0
    f.grounded=false
    f.sound.event('jump')
    return true
  }
}
