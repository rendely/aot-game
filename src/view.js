import * as T from 'three'
import {clamp,damp,lerp,v,random} from './math.js'

export class ChaseCamera {
  camera=new T.PerspectiveCamera(48,1,.06,900)
  pivot=v()
  offset=v()
  zoom=0
  bank=0
  distance=5
  blend=0
  lead=0
  rise=0
  impulse=0
  reset(){
    this.lead=this.rise=this.impulse=this.zoom=this.bank=0
    this.distance=5
  }

  update(f,pilot,dt,opening){
    const cam=this.camera
    const speed=clamp(f.velocity.length()/50)
    const motion=f.settings.motion
    this.zoom=damp(this.zoom,motion?(speed*9+(f.boosting?5:0)):0,5,dt)
    this.bank=damp(this.bank,motion?-.059*f.bank:0,6,dt)
    if(opening)this.blend=0
    else this.blend=Math.min(1,this.blend+dt*2.9)
    const k=1-(1-this.blend)**3
    const aspect=cam.aspect
    cam.fov=lerp(48,67+this.zoom,k)
    cam.updateProjectionMatrix()
    this.pivot.copy(f.pos).y+=1.57
    // Shift the boom, never the player's view angles. Both sights and hook
    // rays still use the actual camera origin after the collision check.
    const flow=f.settings.flow&&motion&&!opening
    this.lead=damp(this.lead,flow?clamp(f.velocity.dot(f.right)*.045,-1.1,1.1):0,6,dt)
    const leap=motion&&!opening?f.leap.pulse:0
    this.rise=damp(this.rise,(flow?-.47*f.flow.arc:0)-.48*leap,8,dt)
    this.impulse=damp(this.impulse,Math.max(flow?f.flow.boostKick*.95:0,leap*.92),22,dt)
    const boom=4.65+this.zoom*.044+this.impulse
    this.offset.copy(f.look).multiplyScalar(-boom)
    if(this.lead)this.offset.addScaledVector(f.right,this.lead)
    this.offset.y+=.72+this.rise-(motion?f.landing*.26:0)
    const full=this.offset.length()
    this.offset.normalize()
    const ideal=f.world.cast(this.pivot,this.offset,full,null,.22)
    const distance=ideal<full?Math.max(.05,ideal-.08):full
    this.distance=Math.min(distance,damp(this.distance,distance,7,dt))
    cam.position.copy(this.pivot).addScaledVector(this.offset,this.distance)
    cam.position.y=Math.max(.26,cam.position.y)
    if(k<1){
      const shift=clamp((aspect-1.42)*.68,-.12,.5)
      cam.position.lerp(v(-.76-shift,25.03,100.28),1-k)
    }
    cam.rotation.set(lerp(-.128,f.pitch,k),lerp(.049,f.yaw,k),this.bank*k,'YXZ')
    cam.updateMatrixWorld()
    pilot.root.visible=k<.5||this.distance>.9
    pilot.shadow.visible&&=pilot.root.visible
  }
}

export class Instruments {
  projected=v()
  from=v()
  to=v()
  temp=v()
  jets=[]
  constructor(canvas){
    this.canvas=canvas
    this.ctx=canvas.getContext('2d')
    const rand=random(3714)
    this.streaks=Array.from({length:78},()=>[rand()*Math.PI*2,rand(),rand(),rand()])
  }
  resize(w,h){
    this.w=w;this.h=h
    const d=Math.min(devicePixelRatio,2)
    this.canvas.width=Math.round(w*d)
    this.canvas.height=Math.round(h*d)
    this.ctx.setTransform(d,0,0,d,0,0)
  }
  project(point,cam,out){
    this.projected.copy(point).applyMatrix4(cam.matrixWorldInverse)
    const depth=-this.projected.z
    this.projected.z=Math.min(-.04,this.projected.z)
    this.projected.applyMatrix4(cam.projectionMatrix)
    return out.set((this.projected.x+1)*.5*this.w,(1-this.projected.y)*.5*this.h,depth)
  }
  draw(f,cam,pilot,t,dt){
    const p=this.ctx,w=this.w,h=this.h,x=w/2,y=h/2
    p.clearRect(0,0,w,h)
    const speed=f.velocity.length()
    if(f.settings.motion){
      const fast=Math.max(clamp((speed-25)/28),f.leap.pulse)
      if(fast>0){
        p.save()
        p.translate(x,y);p.scale(x,y)
        p.strokeStyle='white'
        for(const [a,shift,len,alpha] of this.streaks){
          const r=.54+((shift+t*(1.42+len))%1)*.72
          const l=(.055+.19*len)*fast,dx=Math.cos(a),dy=Math.sin(a)
          p.globalAlpha=fast*.46*alpha*clamp((r-.54)*3.2)
          p.lineWidth=(.94+len)/y
          p.beginPath();p.moveTo(r*dx,r*dy);p.lineTo((r+l)*dx,(r+l)*dy);p.stroke()
        }
        p.restore()
      }
      // Short, tapered speed lines travel with the pilot on takeoff. Project
      // the actual jump so they trail a wall kick just as they do a high leap.
      if(f.leap.pulse>0&&pilot.root.visible){
        const pulse=f.leap.pulse
        const center=this.temp.copy(f.pos)
        center.y+=.85
        this.project(center,cam,this.from)
        this.project(center.addScaledVector(f.velocity,-.04),cam,this.to)
        if(this.from.z>1&&this.to.z>.5){
          p.save()
          p.translate(this.from.x,this.from.y)
          p.rotate(Math.atan2(this.to.y-this.from.y,this.to.x-this.from.x))
          p.fillStyle='#fff7db'
          const scale=h/Math.max(4,this.from.z)
          for(let i=0;i<12;i++){
            const [,shift,len,alpha]=this.streaks[i]
            const tail=(.16+shift*.85-pulse*.5)*scale
            const side=(i%2?1:-1)*(.24+len*.69)*scale
            p.globalAlpha=pulse*(.33+.55*alpha)
            p.beginPath()
            p.moveTo(tail,side)
            p.lineTo(tail+scale*.17,side+scale*.017)
            p.lineTo(tail+scale*(.6+len),side*1.14)
            p.fill()
          }
          p.restore()
        }
      }
      if((f.boosting||f.diving)&&pilot.root.visible){
        for(const port of pilot.ports){
          const pos=port.getWorldPosition(v())
          const thrust=f.diving?v(0,-1,0):f.boostDirection
          pos.addScaledVector(thrust,-.35)
          const vel=thrust.clone().multiplyScalar(-8)
          vel.addScaledVector(f.right,(Math.random()-.5)*2)
          vel.y+=Math.random()*2-1
          this.jets.push({pos,vel,age:0})
        }
      }
      for(let i=this.jets.length-1;i>=0;i--){
        const j=this.jets[i]
        j.age+=dt
        if(j.age>.33){this.jets.splice(i,1);continue}
        j.pos.addScaledVector(j.vel,dt)
        const {x,y,z}=this.project(j.pos,cam,this.temp)
        if(z<1) continue
        p.fillStyle='rgba(234,250,255,'+(.34*(1-j.age/.33)**2)+')'
        p.beginPath();p.arc(x,y,(.045+j.age*.83)*h/z,0,Math.PI*2);p.fill()
      }
    }
    for(let i=0;i<2;i++){
      const reel=f.hooks[i]
      const visible=reel.active||reel.returning
      if(!visible&&(!reel.target||reel.blocked||!f.settings.markers)) continue
      const end=visible?reel.tip:reel.preview
      this.project(end,cam,this.to)
      const bx=this.to.x,by=this.to.y
      if(visible&&pilot.root.visible){
        const port=pilot.ports[i].getWorldPosition(this.temp)
        this.project(port,cam,this.from)
        const ax=this.from.x,ay=this.from.y
        p.beginPath()
        p.moveTo(ax,ay)
        if(reel.rope.edge){
          const pivot=this.project(reel.rope.bend,cam,this.temp)
          p.lineTo(pivot.x,pivot.y)
          if(pivot.z>0)p.lineTo(bx,by)
        }else{
          const bend=reel.caught?0:Math.min(24,Math.hypot(bx-ax,by-ay)*.15)
          p.quadraticCurveTo((ax+bx)*.5+reel.side*bend,(ay+by)*.5+bend+2,bx,by)
        }
        p.lineJoin='round'
        p.lineWidth=2.9;p.strokeStyle='#122131e8';p.stroke()
        p.lineWidth=1;p.strokeStyle='#f1e6cb';p.stroke()
      }
      if(this.to.z<.2||bx<0||bx>w||by<0||by>h)continue
      p.save();p.translate(bx,by);p.rotate(Math.PI*.25)
      p.lineWidth=3.7;p.strokeStyle='#07132794'
      p.strokeRect(-4,-4,8,8)
      p.lineWidth=1.65;p.strokeStyle=reel.caught?'#ffcc33':'#fff'
      p.strokeRect(-4,-4,8,8)
      if(visible){p.fillStyle=p.strokeStyle;p.fillRect(-2,-2,4,4)}
      p.restore()
    }
    // Project the same two rays used for picking. Camera roll and speed
    // zoom can change the screen positions without changing their spread.
    for(const reel of f.hooks){
      this.project(this.temp.copy(cam.position).add(reel.aim),cam,this.to)
      const ready=reel.active||(!reel.returning&&reel.target&&!reel.blocked)
      const color=reel.caught?'#ffcc33':ready?'#fff':'#ffffff96'
      p.save()
      p.translate(this.to.x,this.to.y)
      p.scale(reel.side,1)
      p.beginPath()
      p.arc(0,0,11,-.88,.88)
      p.moveTo(-11*Math.cos(.46),11*Math.sin(.46))
      p.arc(0,0,11,Math.PI-.46,Math.PI+.46)
      p.lineWidth=4;p.strokeStyle='#101c32a6';p.stroke()
      p.lineWidth=2;p.strokeStyle=color;p.stroke()
      p.beginPath();p.arc(0,0,1.8,0,Math.PI*2)
      p.lineWidth=2;p.strokeStyle='#101c3287';p.stroke()
      p.fillStyle=color;p.fill()
      p.restore()
    }
  }
}
