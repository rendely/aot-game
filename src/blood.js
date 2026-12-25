import * as T from 'three'
import {cutAcross,heightsRoster} from './combat.js'
import {clamp,random,v} from './math.js'
import {Mist,turbulence} from './particles.js'
import {Impact,SHEETS} from './impact.js'
import {Splatters} from './splatters.js'

const SPLASH=36,JET=220,EMIT=.88,GRAVITY=32,CAPTURE_DROPS=56
const colors=[0x850412,0xa50011,0xc00016,0x62000e,0xe20915].map(c=>new T.Color(c))
const up=v(0,1,0)

function droplet(){
  const shape=new T.IcosahedronGeometry(1,1)
  const p=shape.attributes.position
  const n=shape.attributes.normal
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),width=.77+.46*y
    n.setXYZ(i,p.getX(i),y*width-.46*(1-y*y),p.getZ(i))
    p.setXYZ(i,p.getX(i)*width,y,p.getZ(i)*width)
  }
  shape.normalizeNormals()
  return shape
}

function wetSurface(){
  const material=new T.MeshPhongMaterial({specular:0xd89b86,shininess:28})
  // A thin reflected sky highlight stays visible in the shade.
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float rim=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.);
      outgoingLight+=vec3(.31,.093,.074)*rim*(.6+.4*normal.y);
      #include <opaque_fragment>`)
  }
  return material
}

function eruption(cut,rng){
  const {normal:back,mark:{node,radius}}=cut
  const along=cutAcross(cut.direction,cut.style,v())
  const cross=v().crossVectors(along,cut.direction).normalize()
  const size=radius?1:Math.sqrt(cut.t.height/16)
  const drops=[]
  // A fast fan follows the blade, then a narrow jet throws off smaller
  // droplets. Stagger launch times so the stream stays connected at speed.
  // A joint cut sprays once. Save the sustained fountain for a killing blow.
  for(let i=0;i<SPLASH+(radius?0:JET);i++){
    const fan=i<SPLASH,core=!fan&&i%3===1
    const phase=fan?0:(i-SPLASH)/JET
    const velocity=v()
    if(i<SHEETS){
      const angle=(i%2)*Math.PI+(Math.floor(i/2)-1)*.54+(rng()-.5)*.36
      velocity.copy(along).multiplyScalar(Math.cos(angle)).addScaledVector(cross,Math.sin(angle))
        .multiplyScalar(8+rng()*7).addScaledVector(back,2+rng()*4)
      velocity.y+=3
    }else if(fan){
      velocity.copy(back).multiplyScalar(3+rng()*4)
        .addScaledVector(along,(rng()-.35)*17).addScaledVector(cross,(rng()-.5)*12)
      velocity.y+=rng()*6
    }else{
      // One coherent strand carries the pressure pulse. The outer drops
      // leave it at increasingly different angles and atomize in flight.
      const angle=core?phase*24:rng()*Math.PI*2
      const spread=core?.56:i%3===2?rng()*1.85:2+rng()*6
      const pressure=1-.55*phase**3+.08*Math.sin(phase*16)
      velocity.copy(back).multiplyScalar(core?5:4+rng()*2)
      velocity.x+=Math.cos(angle)*spread
      velocity.z+=Math.sin(angle)*spread
      velocity.y+=pressure*(core?18.5:11+rng()*12)
    }
    velocity.multiplyScalar(size)
    const r=size*(i<SHEETS?.062+rng()*.041:core?.095+rng()*.026:.016+rng()**2*.066)
    drops.push({velocity,radius:r,core,mist:core&&i%6===1,launch:phase*EMIT,life:fan?.55+rng()*.5:1.3+rng()*.98,
      color:colors[Math.floor(rng()*colors.length)],origin:null})
  }
  return {age:0,node,local:cut.local,previous:cut.point.clone(),along,drops,emit:radius?.15:EMIT}
}

// Two short fans escape either side of the jaw. A closing fist sends
// narrower streams up between the fingers. No sword sparks or long jet.
function captureBurst(shot,rng){
  const bite=shot.kind==='bite',node=bite?shot.t.body.head:shot.limb.palm
  const size=clamp(Math.sqrt(shot.t.height/18),.88,1.45)
  const drops=[]
  for(let i=0;i<CAPTURE_DROPS;i++){
    const phase=clamp((i-16)/(CAPTURE_DROPS-16)),sheet=i<SHEETS
    const angle=(bite?.05:.87)+(rng()-.5)*(sheet?.86:1.74)
    const speed=(sheet?7+rng()*3:3+rng()*9)*(1-.47*phase)
    const velocity=v((i%2?1:-1)*Math.cos(angle)*speed,Math.sin(angle)*speed+1,1+rng()*3)
      .applyAxisAngle(up,shot.t.yaw).multiplyScalar(size)
    drops.push({velocity,radius:(sheet?.044:.012)+rng()**2*.035*size,
      launch:phase*.105,life:.28+rng()*.28,color:colors[Math.floor(rng()*colors.length)]})
  }
  return {age:0,node,local:node.worldToLocal(shot.point.clone()),previous:shot.point.clone(),drops,emit:0}
}

export class BloodSpray {
  bursts=[]
  rng=random(4601)
  transform=new T.Object3D()
  velocity=v()
  source=v()
  previous=v()
  constructor(scene){
    this.mist=new Mist(scene,64,true)
    this.impact=new Impact(scene)
    this.splatters=new Splatters(scene,turbulence())
    // Allow all four joint sprays to overlap the neck eruptions.
    const mesh=this.mesh=new T.InstancedMesh(droplet(),wetSurface(),heightsRoster.length*(SPLASH+JET+1)+4*(SPLASH+1)+CAPTURE_DROPS)
    mesh.setColorAt(0,colors[0])
    mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled=false
    mesh.visible=false
    scene.add(mesh)
  }

  update(combat,dt,world,motion=true){
    if(combat.titans!==this.roster){
      this.roster=combat.titans
      this.bursts.length=0
      this.mist.clear()
      this.splatters.clear()
      this.last=null
      this.captureAge=0
    }
    const {mesh,transform:m,velocity,source}=this
    const shot=combat.capture,cut=combat.slash
    // The world clock stops during the cutscene. Only advance once per
    // change of capture time, even across pause, resize and skipped frames.
    if(shot){
      dt=shot.age-this.captureAge
      this.captureAge=shot.age
    }
    const hit=shot||cut,hitAge=shot?shot.age-shot.impact:cut?.hitAge
    let fresh
    if(hit?.point&&hitAge>=0&&hit!==this.last){
      fresh=shot?captureBurst(shot,this.rng):eruption(cut,this.rng)
      this.bursts.push(fresh)
      this.last=hit
      if(shot)this.impact.startSheets(shot.point,fresh.drops)
      else this.impact.start(cut,fresh.drops)
      for(let i=0;i<(shot?14:24);i++){
        velocity.copy(fresh.drops[i].velocity).multiplyScalar(.58+this.rng()*.47)
        this.mist.add(hit.point,velocity,(1.1+this.rng()*1.68)*(shot?.6:1),.24+this.rng()*.27,this.rng(),hitAge-dt)
      }
    }
    this.impact.update(hitAge??Infinity,!shot&&motion)
    mesh.count=0
    for(let i=this.bursts.length-1;i>=0;i--){
      const b=this.bursts[i]
      const start=b.age
      b.age+=b===fresh?hitAge:dt
      const end=b.age
      source.copy(b.local).applyMatrix4(b.node.matrixWorld)
      if(end<b.emit){
        m.position.copy(source)
        m.quaternion.setFromUnitVectors(up,b.along)
        m.scale.set(.115,.68,.115).multiplyScalar(clamp((b.emit-end)*6))
        m.updateMatrix()
        mesh.setColorAt(mesh.count,colors[0])
        mesh.setMatrixAt(mesh.count++,m.matrix)
      }
      let active=end<b.emit
      for(const drop of b.drops){
        const age=end-drop.launch
        if(age<0)break
        if(drop.landed||age>=drop.life)continue
        // Sample the moving source at launch. After release the droplet
        // follows its own ballistic arc, independent of the body.
        if(!drop.origin){
          const u=end>start?clamp((drop.launch-start)/(end-start)):1
          drop.origin=b.previous.clone().lerp(source,u)
          if(drop.mist)this.mist.add(drop.origin,drop.velocity,1.15,.33,this.rng(),age-dt)
        }
        m.position.copy(drop.origin).addScaledVector(drop.velocity,age)
        m.position.y-=.5*GRAVITY*age*age
        if(world&&end>start){
          const before=Math.max(0,start-drop.launch)
          this.previous.copy(drop.origin).addScaledVector(drop.velocity,before)
          this.previous.y-=.5*GRAVITY*before*before
          drop.landed=this.splatters.land(world,this.previous,m.position,drop.radius)
          if(drop.landed)continue
        }
        if(m.position.y<0)continue
        active=true
        velocity.copy(drop.velocity)
        velocity.y-=GRAVITY*age
        const pressure=drop.core?clamp(1-age*1.54):0
        const r=drop.radius*clamp((drop.life-age)*5)*(drop.core?.39+.61*pressure:1)
        m.scale.set(r,r*(1+velocity.length()*(.093+.11*pressure)),r)
        m.quaternion.setFromUnitVectors(up,velocity.normalize())
        m.updateMatrix()
        mesh.setColorAt(mesh.count,drop.color)
        mesh.setMatrixAt(mesh.count++,m.matrix)
      }
      b.previous.copy(source)
      if(!active)this.bursts.splice(i,1)
    }
    this.mist.update(dt)
    this.splatters.update(dt)
    mesh.visible=mesh.count>0
    if(mesh.visible){
      mesh.instanceMatrix.needsUpdate=true
      mesh.instanceColor.needsUpdate=true
    }
  }
}
