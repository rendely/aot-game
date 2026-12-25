import * as T from 'three'
import {noiseField} from './relief.js'

// One sun for the panorama, shadows, glass and atmospheric scattering.
export const sun=new T.Vector3(.43,.245,-1).normalize()
export const quality={
  performance:{pixels:1200000,ratio:1,shadow:2048,mirror:0},
  balanced:{pixels:2100000,ratio:1.5,shadow:3072,mirror:384},
  high:{pixels:3600000,ratio:2,shadow:4096,mirror:640}
}
export function pixelRatio(profile,w,h,dpr){
  return Math.min(dpr,profile.ratio,Math.sqrt(profile.pixels/(w*h)))
}

// Integral of an exponential density profile along the eye ray. The limit
// for horizontal rays avoids a division by zero when skimming a rooftop.
const haze=`
  vec3 ray = -vViewPosition * mat3(viewMatrix);
  float distanceToEye = length(ray);
  float slope = ray.y * .024;
  float integral = abs(slope)<.01 ? 1.-.5*slope : (1.-exp(-slope))/slope;
  float column = exp(-.024*cameraPosition.y)*integral;
  float scatter = 1.-exp(-distanceToEye*mix(.31,1.55,smoothstep(0.,175.,distanceToEye))*(.0005+.0023*column));
  float forwardLight = max(0.,dot(ray/max(.001,distanceToEye),sunDirection));
  float glow = pow(forwardLight,13.);
  vec3 air = mix(vec3(.29,.56,.93),vec3(1.44,.765,.255),glow);
  // Project broad banks of skylight parallel to the sunlight. Average the
  // density at two depths so the shafts move with the camera in world space.
  vec2 origin = cameraPosition.xy-cameraPosition.z*sunDirection.xy/sunDirection.z;
  vec2 delta = ray.xy-ray.z*sunDirection.xy/sunDirection.z;
  float sheet = .5*(texture2D(cloudLight,(origin+.23*delta)*.011).r+
                    texture2D(cloudLight,(origin+.71*delta)*.011).r);
  air *= .65+.79*sheet;
  outgoingLight = mix(outgoingLight,air,scatter);
  outgoingLight += vec3(1.,.57,.21)*glow*smoothstep(.46,.82,sheet)*min(.18,distanceToEye*.0024);
`

// Four depth comparisons and a bilinear blend for the low-cost city shader.
// The regular PCFSoft kernel is still used on characters and higher presets.
const cheapShadow=`
  #include <shadowmap_pars_fragment>
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    float compactShadow(sampler2D depths, vec2 size, float intensity, float bias, float radius, vec4 coord){
      vec2 pixel = coord.xy*size-.5;
      vec2 uv = (floor(pixel)+.5)/size;
      vec2 f = fract(pixel);
      vec2 stepUV = 1./size;
      float depth = coord.z + bias;
      float a = texture2DCompare(depths,uv,depth);
      float b = texture2DCompare(depths,uv+vec2(stepUV.x,0.),depth);
      float c = texture2DCompare(depths,uv+vec2(0.,stepUV.y),depth);
      float d = texture2DCompare(depths,uv+stepUV,depth);
      return mix(1.,mix(mix(a,b,f.x),mix(c,d,f.x),f.y),intensity);
    }
    #define getShadow compactShadow
  #endif
`
const cheapHaze=`
  vec3 ray = -vViewPosition * mat3(viewMatrix);
  float dist = length(ray);
  float glow = pow(max(0.,dot(ray/max(.001,dist),sunDirection)),13.);
  vec3 air = mix(vec3(.29,.56,.93),vec3(1.44,.765,.255),glow);
  outgoingLight = mix(outgoingLight,air,1.-exp(-dist*dist*.000015));
`

let lightMap
function shafts(){
  if(!lightMap){
    const field=noiseField(128,363,[[5,.52],[12,.23],[24,.11],[48,.044]])
    const data=Uint8Array.from(field,x=>Math.min(255,Math.max(0,125+x*239)))
    lightMap=new T.DataTexture(data,128,128,T.RedFormat)
    lightMap.wrapS=lightMap.wrapT=T.RepeatWrapping
    lightMap.magFilter=lightMap.minFilter=T.LinearFilter
    lightMap.needsUpdate=true
  }
  return lightMap
}

// Patch only the lighting stage. Three still owns shadows, fog declarations,
// color management, instancing and the final display transform.
export function lit(material,kind='plain',fast=false){
  material.customProgramCacheKey=()=>kind+(fast?'-fast':'')
  material.onBeforeCompile=shader=>{
    shader.uniforms.sunDirection={value:sun}
    if(fast){
      shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmap_pars_fragment>',cheapShadow)
      if(kind==='windows')shader.fragmentShader=shader.fragmentShader.replace('#include <aomap_fragment>',`
        vec4 texelRoughness = texture2D(aoMap,vAoMapUv);
        float roughnessFactor = texelRoughness.g;
        reflectedLight.indirectDiffuse *= texelRoughness.r;`)
    }else shader.uniforms.cloudLight={value:shafts()}
    let extra=''
    if(kind==='actor'){
      const varying='varying vec2 vFinish;\n'
      shader.vertexShader=varying+'attribute vec2 finish;\n'+shader.vertexShader
        .replace('#include <begin_vertex>','#include <begin_vertex>\n vFinish = finish;')
      shader.fragmentShader=varying+shader.fragmentShader
      extra=`
        float edge = pow(1.-saturate(dot(normal,geometryViewDir)),3.);
        float nl = dot(normal,directLight.direction);
        vec3 halfRay = normalize(geometryViewDir+directLight.direction);
        float polish = vFinish.y;
        vec3 worldN = normal * mat3(viewMatrix);
        float bounce = saturate(dot(worldN,vec3(-.72,.62,.31)));
        outgoingLight *= .71+.42*saturate(worldN.y+.33);
        outgoingLight += (diffuseColor.rgb+.025)*vec3(.22,.32,.46)*bounce;
        outgoingLight += polish*vec3(.13,.24,.32)*pow(bounce,4.);
        // Wrapped diffuse and red-biased transmission on skin and thin cloth.
        float wrap = saturate((nl+.48)/1.48)-saturate(nl);
        float back = pow(saturate(dot(-geometryViewDir,directLight.direction)),4.);
        outgoingLight += diffuseColor.rgb*vec3(1.,.42,.27)*vFinish.x*
          (wrap*.65+back*(.067+.46*edge))*directLight.color;
        float glint = pow(saturate(dot(halfRay,normal)),mix(16.,84.,polish));
        outgoingLight += directLight.color*(.018+.55*polish)*glint*saturate(nl*4.);
        outgoingLight += edge*(vec3(.044,.085,.135)+directLight.color*(.22+.3*polish)*saturate(nl+.46));
      `
    }else if(kind==='windows'){
      // A constant floor per facade plus integer UVs keeps one pane lit
      // even if a global grid boundary would have split the window.
      shader.vertexShader='varying float vFacade;\n'+shader.vertexShader
        .replace('#include <begin_vertex>',`#include <begin_vertex>
          vFacade = dot(position.xz,normal.xz);`)
      shader.fragmentShader='varying float vFacade;\n'+shader.fragmentShader
      extra=`
        // Smooth texels are panes. Vary the sky reflection and warm interiors
        // per bay without another set of facade materials.
        float glass = 1.-smoothstep(.29,.56,roughnessFactor);
        vec3 cell = vec3(floor(vMapUv),floor(vFacade+.5));
        float lamp = fract(dot(cell,vec3(.317,.789,.419)));
        float reflection = pow(1.-saturate(dot(normal,geometryViewDir)),3.);
        vec3 skyTint = vec3(.087,.23,.39)*(.25+reflection+.16*lamp);
        float light = glass+texelRoughness.b*.16;
        outgoingLight += glass*skyTint+step(.89,lamp)*light*vec3(1.48,.58,.12);
      `
    }
    shader.fragmentShader='uniform sampler2D cloudLight; uniform vec3 sunDirection;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',extra+(fast?cheapHaze:haze)+'\n#include <opaque_fragment>')
      .replace('#include <fog_fragment>','')
  }
  return material
}

// Fade the contact shadow to zero at the edge instead of a hard disk.
export function contactShadow(color){
  const mat=new T.MeshBasicMaterial({color,transparent:true,depthWrite:false,side:T.DoubleSide})
  mat.forceSinglePass=true
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 vDisk;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n vDisk = uv*2.-1.;')
    shader.fragmentShader='varying vec2 vDisk;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        diffuseColor.a *= 1.-smoothstep(.035,1.,dot(vDisk,vDisk));
        #include <opaque_fragment>`)
  }
  return mat
}

// A pair of additive Gaussian lobes around each hot core. Only these small,
// depth-tested quads are shaded. No full-screen HDR buffers or blur passes.
export function bloom(group,count,color,size){
  const material=new T.ShaderMaterial({
    uniforms:{tint:{value:new T.Color(color)},diameter:{value:size}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float diameter;
      varying vec2 offset;
      varying float fade;
      void main(){
        vec4 center=modelViewMatrix*instanceMatrix[3];
        fade=smoothstep(.8,3.,-center.z)*(1.-smoothstep(48.,155.,-center.z));
        offset=position.xy*2.;
        center.xy+=position.xy*diameter;
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader:`
      uniform vec3 tint;
      varying vec2 offset;
      varying float fade;
      void main(){
        float d=dot(offset,offset);
        gl_FragColor=vec4(tint,fade*(.67*exp(-14.*d)+.24*exp(-4.6*d)));
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(),material,count)
  mesh.frustumCulled=false
  group.add(mesh)
  return mesh
}

// Balanced samples real frame intervals only during play. A slow streak
// costs one resolution step. Recovery waits longer to avoid resize churn.
export class FrameBudget {
  level=0
  elapsed=0
  frames=0
  fast=0
  get scale(){return [1,.85,.7][this.level]}
  sample(ms){
    if(ms<=0||ms>150)return false
    this.elapsed+=ms
    this.frames++
    if(this.elapsed<1800)return false
    const mean=this.elapsed/this.frames
    this.elapsed=this.frames=0
    this.fast=mean<=17.5?this.fast+1:0
    if(mean>22&&this.level<2)this.level++
    else if(this.fast>=6&&this.level>0)this.level--
    else return false
    this.fast=0
    return true
  }
}
