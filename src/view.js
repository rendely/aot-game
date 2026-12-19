import * as T from 'three'
import {clamp,damp,lerp,v,random,smooth} from './math.js'
import {ATTACK_RADIUS,clearPath,cutAcross,projectMark} from './combat.js'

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
  shoulder=0
  reset(){
    this.shoulder=this.lead=this.rise=this.impulse=this.zoom=this.bank=0
    this.distance=5
  }

  update(f,pilot,dt,opening){
    const cam=this.camera
    const speed=clamp(f.velocity.length()/50)
    const motion=f.settings.motion
    const dash=motion&&f.combat?.dash,cut=f.combat?.slash,hit=cut?.hitAge
    const punch=motion&&hit<.24?Math.cos(hit*53)*(1-hit/.24)**3:0
    this.zoom=damp(this.zoom,dash?17:motion?(speed*9+(f.boosting?5:0)):0,dash?18:5,dt)
    this.bank=damp(this.bank,motion?-.059*f.bank:0,6,dt)
    if(opening)this.blend=0
    else this.blend=Math.min(1,this.blend+dt*2.9)
    const k=1-(1-this.blend)**3
    const aspect=cam.aspect
    cam.fov=lerp(48,67+this.zoom-6*punch,k)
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
    // Move just off the attack line so the pilot doesn't hide the blade.
    // Keep the boom collision-tested and converge back on the mark.
    const action=dash||(motion&&cut?.boosted&&hit<.28&&cut)
    const side=action?.style===1?-1:1
    const weight=dash?1:action?(1-hit/.28)**2:0
    this.shoulder=damp(this.shoulder,1.85*side*weight,20,dt)
    this.offset.addScaledVector(f.right,this.shoulder)
    this.offset.y+=.72+this.rise-(motion?f.landing*.26:0)+.16*punch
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
    cam.rotation.set(lerp(-.128,f.pitch,k),lerp(.049,f.yaw,k),(this.bank+.036*punch)*k,'YXZ')
    if(Math.abs(this.shoulder)>.001){
      const mark=dash?dash.mark.point:cut?.point
      const range=mark?Math.max(5,cam.position.distanceTo(mark)):8
      const parallax=this.shoulder*this.distance/full/range
      cam.rotateY(parallax)
      cam.rotateX(-Math.abs(parallax)*.4)
    }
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
  vignette(color,strength){
    const p=this.ctx,x=this.w/2,y=this.h/2
    p.save()
    p.translate(x,y)
    p.scale(x,y)
    const veil=p.createRadialGradient(0,0,.34,0,0,1.35)
    veil.addColorStop(0,'transparent')
    veil.addColorStop(1,color)
    p.globalAlpha=strength
    p.fillStyle=veil
    p.fillRect(-1,-1,2,2)
    p.restore()
  }
  capture(shot,motion){
    const p=this.ctx
    p.clearRect(0,0,this.w,this.h)
    const since=shot.age-shot.impact
    const pulse=motion&&since>=0?clamp(1-since/.27):0
    this.vignette('#580d21',.34+.24*smooth(shot.age/shot.impact)+.41*pulse)
    if(pulse){
      p.fillStyle='rgba(154,26,24,'+pulse*.28+')'
      p.fillRect(0,0,this.w,this.h)
    }
  }
  attackSight(combat,locked){
    const p=this.ctx,r=this.h*ATTACK_RADIUS
    const dash=combat.dash
    p.save()
    p.translate(this.w/2,this.h/2)
    // Leave a clean window for the selected mark.
    p.scale(r/18,r/18)
    if(dash)p.rotate(dash.age*7)
    p.globalAlpha=locked||dash ? 1 : combat.delay ? .42 : .82
    p.beginPath()
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2,half=locked||dash ? .66 : .29
      p.moveTo(Math.cos(a-half)*18,Math.sin(a-half)*18)
      p.arc(0,0,18,a-half,a+half)
      p.moveTo(Math.cos(a)*18,Math.sin(a)*18)
      p.lineTo(Math.cos(a)*24,Math.sin(a)*24)
    }
    p.strokeStyle='#0b192de0'
    p.lineWidth=4.5
    p.stroke()
    p.strokeStyle=locked||dash?'#ffcf39':'#fff'
    p.lineWidth=locked||dash?2.8:1.8
    p.stroke()
    if(!locked&&!dash){
      p.beginPath()
      p.arc(0,0,1.6,0,Math.PI*2)
      p.strokeStyle='#101c32cc'
      p.lineWidth=2
      p.stroke()
      p.fillStyle='#fff'
      p.fill()
    }else if(locked){
      p.fillStyle='#0b192def'
      p.fillRect(-38,30,76,20)
      p.fillStyle='#ffcf39'
      p.fillRect(-36,32,16,16)
      p.font='bold 12px "Helvetica Neue", Arial, sans-serif'
      p.textAlign='center'
      p.fillStyle='#0b192d'
      p.fillText('F',-28,44)
      p.fillStyle='#fff'
      p.fillText('STRIKE',8,44)
    }
    p.restore()
  }

  strikeBurst(cut,cam){
    const age=cut.hitAge
    if(!(age<.28))return
    const {x,y,z}=this.project(cut.point,cam,this.from)
    if(z<.3)return
    const across=cutAcross(cut.direction,cut.style,this.temp)
    this.project(across.add(cut.point),cam,this.to)
    const p=this.ctx,u=age/.28,r=this.h*clamp(1.65/z,.07,.36)
    p.save()
    p.translate(x,y)
    p.rotate(Math.atan2(this.to.y-y,this.to.x-x))
    // A short white incision follows the projected edge. Longer shards
    // peel away along the same arc while the center fades.
    const flare=clamp(1-u*3)
    if(flare){
      const light=p.createRadialGradient(0,0,0,0,0,r*.59)
      light.addColorStop(0,'#ffffff')
      light.addColorStop(.22,'#ffedabb3')
      light.addColorStop(1,'#ffb51a00')
      p.globalAlpha=flare
      p.fillStyle=light
      p.fillRect(-r,-r,r*2,r*2)
    }
    for(let i=0;i<24;i++){
      const [a,d,len,opacity]=this.streaks[i]
      const beam=i<2,angle=beam?i*Math.PI:a
      const length=beam?1.25:.11+.35*len
      const start=beam?0:r*(.07+d*.18+(1-(1-u)**2)*(.3+len))
      const end=start+r*length*(1-u)
      const width=r*(beam ? .038 : .006+.023*d)*(1-u)
      const dx=Math.cos(angle),dy=Math.sin(angle)
      p.globalAlpha=beam?clamp(1-u*2.2):(1-u)*(.5+.5*opacity)
      p.fillStyle=beam||i%3===0?'#fff':i%3===1?'#ffd54a':'#b4f5ff'
      p.beginPath()
      p.moveTo(start*dx-width*dy,start*dy+width*dx)
      p.lineTo(end*dx,end*dy)
      p.lineTo(start*dx+width*dy,start*dy-width*dx)
      p.fill()
    }
    p.restore()
  }

  combatHud(f,cam,combat,locked){
    const p=this.ctx,w=this.w,h=this.h
    const {slash,titans,prompt}=combat
    const scale=clamp(h/810,.88,1.48)
    p.save()
    const plate=(t,x,y,focus)=>{
      const attack=t.attack
      const warning=attack&&!attack.resolved
      const boss=focus&&t.boss
      const message=!t.hp?'DOWN':warning?attack.type.toUpperCase():
        boss?(t.hp===1?'STRIKE THE NAPE':(t.marks.length-t.hp)+' / 4 CUTS'):''
      const size=boss?228:focus?168:90
      p.save()
      p.translate(Math.round(x),Math.round(y))
      p.scale(scale,scale)
      p.fillStyle='#0b1b2dec'
      p.fillRect(-size/2-5,-23,size+10,boss?44:34)
      p.font='bold '+(focus?13:11)+'px "Helvetica Neue", Arial, sans-serif'
      p.textAlign=message?'left':'center'
      p.fillStyle='#fff'
      p.fillText(t.kind.toUpperCase(),message?-size/2:0,-7)
      if(message){
        p.textAlign='right'
        p.fillStyle=t.hp?'#ffbf59':'#ffde76'
        p.fillText(message,size/2,-7)
      }
      if(boss){
        p.textAlign='left'
        p.font='bold 11px "Helvetica Neue", Arial, sans-serif'
        for(const [part,start] of [['knee',-114],['elbow',3]]){
          p.fillStyle='#cedce7'
          p.fillText(part.toUpperCase()+'S',start,12)
          for(const mark of t.body.joints)if(mark.part===part){
            const x=start+54+(mark.s>0?26:0)
            p.fillStyle=mark.cut?'#445264':mark===locked?'#fff':'#ffca32'
            p.fillRect(x,4,23,7)
            if(mark.cut){
              p.fillStyle='#86f5da'
              p.fillText('✓',x+7,12)
            }
          }
        }
      }else{
        const unit=(size+3)/t.marks.length
        for(let i=0;i<t.marks.length;i++){
          p.fillStyle=i<t.hp?(t.flash>.15?'#fff3d4':'#ff6651'):i===t.hp&&t.flash>.06?'#ffb743':'#415161'
          p.fillRect(-size/2+i*unit,0,unit-3,6)
        }
      }
      if(warning){
        p.fillStyle='#ffc442'
        p.fillRect(-size/2-5,-26,(size+10)*attack.age/attack.windup,3)
      }
      if(focus&&t===prompt&&!locked){
        p.fillStyle='#ffca32'
        p.fillRect(-41,boss?22:12,82,22)
        p.fillStyle='#142331'
        p.textAlign='center'
        p.fillText('F   SLASH',0,boss?38:28)
      }
      p.restore()
    }
    // Hold the relevant bar on screen through a fast pass, even after its
    // owner's head goes above the camera or behind the pilot.
    const focus=combat.dash?.t||locked?.t||prompt||titans.find(t=>t.attack&&!t.attack.resolved)||slash?.t||
      titans.find(t=>t.hp&&t.chasing&&t.pos.distanceToSquared(f.pos)<(t.height+5)**2)
    for(const t of titans){
      let marked=false
      for(const mark of t.marks){
        if(!projectMark(f.world,cam,mark,this.to))continue
        marked=true
        p.save()
        p.translate((this.to.x+1)*w/2,(1-this.to.y)*h/2)
        p.scale(scale,scale)
        p.beginPath()
        for(const side of [-1,1]){
          p.moveTo(side*6,-6)
          p.lineTo(side*12,0)
          p.lineTo(side*6,6)
        }
        // Show one shared lock on the moving mark instead of covering
        // it with a pair of overlapping anchor diamonds.
        if(!locked&&f.settings.markers&&f.hooks.some(h=>h.napeAim&&h.targetNode===mark.node&&!h.active&&!h.returning&&!h.blocked)){
          for(const y of [-9,9]){
            p.moveTo(-4,y)
            p.lineTo(4,y)
          }
        }
        p.moveTo(-4,2)
        p.lineTo(4,-2)
        p.strokeStyle='#101c32cf'
        p.lineWidth=5
        p.stroke()
        p.strokeStyle=mark===combat.promptMark||mark===locked||mark===combat.dash?.mark?'#fff':'#ffca32'
        p.lineWidth=2.5
        p.stroke()
        p.restore()
      }
      // Keep the center clear for the face and finishing mark, even when
      // another Titan is close enough to trigger its own warning.
      if(t.boss&&(marked||t===focus||t.chasing)){
        plate(t,w*.97-119*scale,h*.04+23*scale,true)
        continue
      }
      if(t===focus||!t.hp||cam.position.distanceToSquared(t.pos)>115**2)continue
      const above=this.temp.copy(t.pos).setY(t.height*1.1+.6)
      const {x,y,z}=this.project(above,cam,this.to)
      if(z<1||x<50||x>w-50||y<28||y>h-24)continue
      if(!clearPath(f.world,cam.position,above.setY(.92*t.height)))continue
      plate(t,x,y,false)
    }
    if(focus&&!focus.boss)plate(focus,w/2,h*.13+13*scale,true)
    p.restore()
  }
  draw(f,cam,pilot,t,dt,combat){
    const p=this.ctx,w=this.w,h=this.h,x=w/2,y=h/2
    p.clearRect(0,0,w,h)
    const fighting=f.settings.titans&&combat
    const locked=fighting&&combat.attackMark(f)
    if(fighting&&f.settings.motion&&combat.timeScale<1)this.vignette('#0b2352',.8*(1-combat.timeScale))
    if(fighting)this.combatHud(f,cam,combat,locked)
    const speed=f.velocity.length()
    if(f.settings.motion){
      const fast=Math.max(clamp((speed-25)/28),f.leap.pulse)
      if(fast>0){
        p.save()
        p.translate(x,y);p.scale(x,y)
        p.strokeStyle='white'
        const rush=combat?.dash,inner=rush ? .31 : .54
        for(const [a,shift,len,alpha] of this.streaks){
          const r=inner+((shift+t*(1.42+len)*(rush?2:1))%1)*.72
          const l=(.055+.19*len)*fast,dx=Math.cos(a),dy=Math.sin(a)
          p.globalAlpha=fast*(rush ? .84 : .46)*alpha*clamp((r-inner)*3.2)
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
      if(dt&&(f.boosting||f.diving)&&pilot.root.visible){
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
      if(!visible&&(!reel.target||reel.blocked||!f.settings.markers||reel.napeAim))continue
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
    if(fighting){
      if(f.settings.motion&&combat.slash?.point)this.strikeBurst(combat.slash,cam)
      if(!(combat.slash?.hitAge<.2))this.attackSight(combat,locked)
      if(combat.dash)return
    }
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
