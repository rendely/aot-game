import * as T from 'three'
import {cutAcross,heightsRoster} from './combat.js'
import {clamp,random,v} from './math.js'

const SPLASH=36,JET=220,EMIT=.88,GRAVITY=32
const colors=[0x8d0015,0xbf001c,0xe51428,0x760017,0xfb2933].map(c=>new T.Color(c))
const up=v(0,1,0)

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
    const fan=i<SPLASH,core=!fan&&i%3!==0
    const phase=fan?0:(i-SPLASH)/JET
    const velocity=v()
    if(fan){
      velocity.copy(back).multiplyScalar(3+rng()*4)
        .addScaledVector(along,(rng()-.35)*17).addScaledVector(cross,(rng()-.5)*12)
      velocity.y+=rng()*6
    }else{
      const angle=rng()*Math.PI*2
      const spread=core?rng()*1.8:2+rng()*6
      const pressure=1-.55*phase**3+.08*Math.sin(phase*16)
      velocity.copy(back).multiplyScalar(4+rng()*2)
      velocity.x+=Math.cos(angle)*spread
      velocity.z+=Math.sin(angle)*spread
      velocity.y+=pressure*(core?17+rng()*3:11+rng()*12)
    }
    velocity.multiplyScalar(size)
    const radius=size*(core?.105+rng()*.115:.038+rng()*.088)
    drops.push({velocity,radius,launch:phase*EMIT,life:fan?.55+rng()*.5:1.3+rng()*.98,
      color:colors[Math.floor(rng()*colors.length)],origin:null})
  }
  return {age:0,node,local:cut.local,previous:cut.point.clone(),along,drops,emit:radius?.15:EMIT}
}

export class BloodSpray {
  bursts=[]
  rng=random(4601)
  transform=new T.Object3D()
  velocity=v()
  source=v()
  constructor(scene){
    // Allow all four joint sprays to overlap the neck eruptions.
    const mesh=this.mesh=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
      new T.MeshBasicMaterial(),heightsRoster.length*(SPLASH+JET+1)+4*(SPLASH+1))
    mesh.setColorAt(0,colors[0])
    mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled=false
    mesh.visible=false
    scene.add(mesh)
  }

  update(combat,dt){
    if(combat.titans!==this.roster){
      this.roster=combat.titans
      this.bursts.length=0
      this.last=null
    }
    const {mesh,transform:m,velocity,source}=this
    const cut=combat.slash
    let fresh
    if(cut?.point&&cut!==this.last){
      fresh=eruption(cut,this.rng)
      this.bursts.push(fresh)
      this.last=cut
    }
    mesh.count=0
    for(let i=this.bursts.length-1;i>=0;i--){
      const b=this.bursts[i]
      const start=b.age
      b.age+=b===fresh?cut.hitAge:dt
      const end=b.age
      source.copy(b.local).applyMatrix4(b.node.matrixWorld)
      if(end<b.emit){
        m.position.copy(source)
        m.quaternion.setFromUnitVectors(up,b.along)
        m.scale.set(.16,.78,.16).multiplyScalar(clamp((b.emit-end)*6))
        m.updateMatrix()
        mesh.setColorAt(mesh.count,colors[0])
        mesh.setMatrixAt(mesh.count++,m.matrix)
      }
      let active=end<b.emit
      for(const drop of b.drops){
        const age=end-drop.launch
        if(age<0)break
        if(age>=drop.life)continue
        // Sample the falling neck at launch. After release the droplet
        // follows its own ballistic arc, independent of the body.
        if(!drop.origin){
          const u=end>start?clamp((drop.launch-start)/(end-start)):1
          drop.origin=b.previous.clone().lerp(source,u)
        }
        m.position.copy(drop.origin).addScaledVector(drop.velocity,age)
        m.position.y-=.5*GRAVITY*age*age
        if(m.position.y<0)continue
        active=true
        velocity.copy(drop.velocity)
        velocity.y-=GRAVITY*age
        const r=drop.radius*clamp((drop.life-age)*5)
        m.scale.set(r,r*(1+velocity.length()*.15),r)
        m.quaternion.setFromUnitVectors(up,velocity.normalize())
        m.updateMatrix()
        mesh.setColorAt(mesh.count,drop.color)
        mesh.setMatrixAt(mesh.count++,m.matrix)
      }
      b.previous.copy(source)
      if(!active)this.bursts.splice(i,1)
    }
    mesh.visible=mesh.count>0
    if(mesh.visible){
      mesh.instanceMatrix.needsUpdate=true
      mesh.instanceColor.needsUpdate=true
    }
  }
}
