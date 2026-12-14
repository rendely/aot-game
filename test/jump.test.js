import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Flight} from '../src/flight.js'
import {World} from '../src/world.js'
import {JUMP_BUFFER} from '../src/jump.js'
import {v} from '../src/math.js'

const dt=1/120
function pilot(flow=true){
  const settings={flow,assist:false,chain:true,pull:1,boost:1,gravity:1}
  const events=[]
  const f=new Flight(new World(),settings,{event:name=>events.push(name)})
  f.reset(v(0,0,0))
  f.events=events
  return f
}
function steps(f,n=1){
  for(let i=0;i<n;i++)f.step(dt)
}
function jump(f){
  f.jump=JUMP_BUFFER
  steps(f)
}
function approach(f,y,u){
  f.pos.y=y
  f.velocity.copy(u)
  f.grounded=false
  f.coyote=0
  f.basis()
}

for(const flow of [true,false]){
  const model=flow?'Flow':'Classic'
  test(model+' standing jumps stay low on streets and rooftops',()=>{
    for(const y of [0,20]){
      const f=pilot(flow)
      if(y)f.world.add(0,0,50,50,y)
      f.reset(v(0,y,0))
      jump(f)
      assert.ok(!f.grounded&&f.velocity.y>8)
      assert.equal(f.leap.pulse,0)
      let top=y
      for(let i=0;i<360&&!f.grounded;i++){steps(f);top=Math.max(top,f.pos.y)}
      assert.ok(top-y>1.3&&top-y<1.6)
      assert.equal(f.pos.y,y)
      assert.equal(f.events.filter(e=>e==='jump').length,1)
    }
  })
  test(model+' blends in the power jump as running speed increases',()=>{
    let last=0
    for(const speed of [0,3,7,8,9.5,12,15,16,24]){
      const f=pilot(flow)
      f.velocity.x=speed
      f.jump=JUMP_BUFFER
      assert.ok(f.leap.takeOff(f))
      assert.equal(f.velocity.x,speed)
      if(speed<=7)assert.equal(f.velocity.y,8.5)
      else if(speed>=16)assert.equal(f.velocity.y,32)
      else assert.ok(f.velocity.y>last&&f.velocity.y<32)
      last=f.velocity.y
    }
  })
  test(model+' a vertical fall and repeated directional hops cannot generate a power jump',()=>{
    const f=pilot(flow)
    approach(f,.1,v(0,-45,0))
    f.settings.jumpBias=90
    f.keys.add('KeyW')
    for(let i=0;i<4;i++){
      f.jump=JUMP_BUFFER
      for(let j=0;j<20&&f.jump>0;j++)steps(f)
      assert.equal(f.velocity.y,8.5)
      assert.ok(f.velocity.z<0&&f.velocity.z>=-3.5)
      assert.equal(f.leap.pulse,0)
      for(let j=0;j<120&&(f.velocity.y>0||f.pos.y>1);j++)steps(f)
      assert.ok(!f.grounded&&f.velocity.y<0)
    }
  })
  test(model+' buffers a tap before landing and restores horizontal speed early in a slide',()=>{
    for(const y of [0,20])for(const late of [false,true]){
      const f=pilot(flow)
      if(y)f.world.add(0,0,70,70,y)
      approach(f,y+1.5,v(24,-12,-32))
      if(!late)f.jump=JUMP_BUFFER
      steps(f,15)
      if(late){
        assert.ok(f.slideBrake>0)
        steps(f,12)
        assert.ok(Math.hypot(f.velocity.x,f.velocity.z)<26)
        jump(f)
      }else assert.ok(!f.events.includes('slide'))
      assert.ok(f.velocity.y>30&&!f.grounded&&!f.slideBrake)
      assert.ok(f.velocity.x>23&&f.velocity.z< -31)
      assert.ok(Math.abs(f.velocity.x/f.velocity.z+.75)<1e-6)
    }
  })
}

test('a buffered jump on any bare wall keeps lateral speed and redirects impact into lift',()=>{
  for(const n of [v(1,0,0),v(-1,0,0),v(0,0,1),v(0,0,-1)]){
    const f=pilot()
    f.world.add(-n.x*12,-n.z*12,20,20,60)
    const along=v(-n.z,0,n.x)
    approach(f,14,n.clone().multiplyScalar(-36).addScaledVector(along,22))
    jump(f)
    steps(f,7)
    assert.ok(f.velocity.dot(n)>5&&f.velocity.dot(n)<6)
    assert.ok(f.velocity.dot(along)>21&&f.velocity.y>38)
    assert.equal(f.events.filter(e=>e==='jump').length,1)
  }
})

function pin(count,velocity=v(18,-2,-41),flow=true){
  const f=pilot(flow),wall=f.world.add(0,-15,30,10,60)
  approach(f,18,velocity)
  f.pos.z=-9
  f.basis()
  for(let i=0;i<count;i++){
    const h=f.hooks[i]
    h.preview.set(count===1?0:h.side*5,f.origin.y,-10)
    h.target=wall
    f.keys.add(i?'Mouse2':'Mouse0')
    f.fire(h)
    h.age=h.travel
  }
  steps(f)
  assert.ok(f.wallHook&&f.velocity.length()===0)
  return f
}

test('Space kicks free of one or two held hooks, which stay detached until re-pressed',()=>{
  for(const count of [1,2]){
    const f=pin(count)
    steps(f,10)
    jump(f)
    assert.ok(!f.wallHook&&f.velocity.y>40&&f.velocity.x>17)
    assert.ok(f.velocity.z>6&&f.velocity.z<6.2)
    steps(f,14)
    assert.ok(f.hooks.slice(0,count).every(h=>h.blocked&&!h.active))
    f.keys.clear()
    steps(f)
    assert.ok(f.hooks.every(h=>!h.blocked))
    // A soft kick stays inside minimum hook range at eye level.
    // Aim up the wall to catch a fresh anchor above the pilot.
    f.pitch=1.2
    f.keys.add('Mouse0')
    steps(f)
    assert.ok(f.hooks[0].active)
    assert.ok(f.hooks[0].point.y>f.origin.y+2.5)
  }
})

for(const flow of [true,false]){
  const model=flow?'Flow':'Classic'
  test(model+' wall rebound trades reflection for lift and keeps sliding speed',()=>{
    for(const [rebound,out,up] of [[0,4,41.2],[15,6,40.8],[50,20,38],[100,40,34]]){
      const f=pin(1,v(-18,-2,-40),flow)
      f.settings.wallRebound=rebound
      f.jump=JUMP_BUFFER
      assert.ok(f.leap.takeOff(f))
      assert.ok(f.velocity.distanceTo(v(-18,up,out))<1e-8)
    }
  })
  test(model+' a head-on catch climbs by default and kicks back on deliberate input',()=>{
    for(const key of [null,'KeyW','KeyS','KeyA','KeyD']){
      const f=pin(2,v(0,0,-40),flow)
      if(key)f.keys.add(key)
      jump(f)
      const {x,y,z}=f.velocity
      if(key==='KeyS')assert.ok(z>40&&y>15)
      else assert.ok(z>5.9&&z<=6)
      if(key==='KeyA')assert.ok(x< -36)
      if(key==='KeyD')assert.ok(x>36)
      if(!key||key==='KeyW')assert.ok(y>40&&x===0)
    }
  })
  test(model+' a glancing catch clears the wall without losing speed along it',()=>{
    const f=pin(1,v(46,0,-3),flow)
    jump(f)
    assert.ok(f.velocity.x>45&&f.velocity.z>5&&f.velocity.z<6)
    steps(f,12)
    assert.ok(f.pos.z> -9&&!f.nearWall&&!f.wallHook)
  })
  test(model+' a quick kick preserves an upward climb until the brace settles',()=>{
    for(const wait of [0,40]){
      const f=pin(1,v(0,50,-15),flow)
      steps(f,wait)
      jump(f)
      assert.ok(Math.abs(f.velocity.y-(wait?34:50))<.5)
    }
  })
}

test('waiting on a wall gives a fresh kick without reviving a past impact',()=>{
  const f=pin(2)
  steps(f,180)
  jump(f)
  assert.ok(f.velocity.y>33&&f.velocity.y<34&&f.velocity.z>5&&f.velocity.z<6)
  assert.equal(f.velocity.x,0)
})

test('Space still works while sliding down a bare wall after the impact window',()=>{
  const f=pilot()
  f.world.add(0,-12,20,20,60)
  approach(f,24,v(0,0,-36))
  steps(f,64)
  assert.ok(f.velocity.y<0&&f.leap.carry===0&&!f.grounded)
  jump(f)
  assert.ok(f.velocity.z>5&&f.velocity.z<6&&f.velocity.y>33)
})

test('after braking to a full stop there is no stored speed to recover',()=>{
  const f=pilot()
  approach(f,.02,v(45,-10,0))
  steps(f,60)
  assert.equal(f.velocity.x,0)
  jump(f)
  assert.equal(f.velocity.x,0)
  assert.ok(f.velocity.y>8&&f.velocity.y<9)
})

test('run and jump on the same frame works, but later taps cannot steer or double jump',()=>{
  const f=pilot()
  f.keys.add('KeyW')
  jump(f)
  assert.ok(f.velocity.z< -3&&f.velocity.z>=-3.5)
  assert.ok(f.velocity.y>8&&f.velocity.y<9)
  f.keys.clear();f.keys.add('KeyD')
  steps(f,36)
  const before=f.velocity.y
  jump(f)
  steps(f,28)
  assert.ok(f.velocity.y<before&&f.velocity.x===0)
  assert.equal(f.events.filter(e=>e==='jump').length,1)
  assert.equal(f.jump,0)
})

test('jump lift does not eat horizontal speed at the drag threshold',()=>{
  const f=pilot()
  f.velocity.x=57
  jump(f)
  assert.ok(f.velocity.x>56&&f.velocity.y>31)
  assert.ok(f.leap.pulse>0)
  f.reset()
  assert.equal(f.leap.pulse+f.leap.rise+f.leap.carry,0)
})

for(const flow of [true,false]){
  const model=flow?'Flow':'Classic'
  test(model+' adds a camera-relative impulse without replacing incoming motion',()=>{
    for(const keys of [[],['KeyW','KeyS'],['KeyW'],['KeyA'],['KeyS'],['KeyD'],['KeyW','KeyD']]){
      const f=pilot(flow)
      f.yaw=.71
      f.pitch=-1.1
      f.basis()
      const before=v(13,0,-19)
      f.velocity.copy(before)
      for(const key of keys)f.keys.add(key)
      f.jump=JUMP_BUFFER
      assert.ok(f.leap.takeOff(f))
      const added=f.velocity.clone().sub(before)
      const forward=Number(keys.includes('KeyW'))-Number(keys.includes('KeyS'))
      const right=Number(keys.includes('KeyD'))-Number(keys.includes('KeyA'))
      const expected=f.forward.clone().multiplyScalar(forward).addScaledVector(f.right,right)
        .setLength(70).setY(30).setLength(32)
      assert.ok(added.distanceTo(expected)<1e-8)
      assert.equal(f.leap.rise,added.y)
    }
  })

  test(model+' uses the held direction at landing and carries speed through a side jump',()=>{
    for(const buffered of [false,true]){
      const f=pilot(flow)
      approach(f,.5,v(0,-10,-34))
      if(buffered)f.jump=JUMP_BUFFER
      steps(f,4)
      f.keys.add('KeyD')
      steps(f,2)
      if(!buffered){
        steps(f,10)
        assert.ok(f.slideBrake>0)
        jump(f)
      }
      assert.ok(f.velocity.z< -33&&f.velocity.x>29)
      assert.ok(f.velocity.y>12&&f.velocity.y<13)
      assert.equal(f.events.filter(e=>e==='jump').length,1)
    }
  })
}

test('at speed jump bias trades height for horizontal push while neutral jumps stay vertical',()=>{
  for(const bias of [0,30,50,70,90]){
    for(const held of [false,true]){
      const f=pilot()
      f.settings.jumpBias=bias
      f.velocity.x=20
      if(held)f.keys.add('KeyW')
      f.jump=JUMP_BUFFER
      assert.ok(f.leap.takeOff(f))
      assert.ok(f.velocity.y>3)
      assert.equal(f.velocity.x,20)
      assert.ok(Math.abs(Math.hypot(f.velocity.y,f.velocity.z)-32)<1e-8)
      assert.ok(Math.abs(-f.velocity.z/f.velocity.y-(held?bias/(100-bias):0))<1e-8)
    }
  }
})

test('wall kicks allow lateral input and reject a push back into the face',()=>{
  for(const key of ['KeyW','KeyD','KeyS']){
    const f=pin(2)
    steps(f,60)
    f.keys.add(key)
    jump(f)
    assert.ok(!f.wallHook&&f.velocity.z>5&&f.velocity.y>13)
    if(key==='KeyW')assert.ok(f.velocity.y>33)
    if(key==='KeyD')assert.ok(f.velocity.x>30)
    if(key==='KeyS')assert.ok(f.velocity.z>36)
  }
})
