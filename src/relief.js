import * as T from 'three'
import {clamp,random} from './math.js'

// Tileable value noise. Build the octaves at load time, never in a fragment loop.
export function noiseField(n,seed,octaves){
  const rand=random(seed),field=new Float32Array(n*n)
  for(const [cells,amplitude] of octaves){
    const values=Float32Array.from({length:cells*cells},()=>amplitude*(rand()*2-1))
    for(let y=0;y<n;y++){
      const fy=y*cells/n,row=Math.floor(fy),y0=row*cells,y1=(row+1)%cells*cells
      const dy=fy-row,v=dy*dy*(3-2*dy)
      for(let x=0;x<n;x++){
        const fx=x*cells/n,x0=Math.floor(fx),x1=(x0+1)%cells
        const dx=fx-x0,u=dx*dx*(3-2*dx)
        const a=values[y0+x0]*(1-u)+values[y0+x1]*u
        const b=values[y1+x0]*(1-u)+values[y1+x1]*u
        field[y*n+x]+=a+(b-a)*v
      }
    }
  }
  return field
}

export function dataMap(data,n){
  const texture=new T.DataTexture(data,n,n)
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.magFilter=T.LinearFilter
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.generateMipmaps=true
  texture.needsUpdate=true
  return texture
}

// Canvas rows start at the eave-facing top of a texture. Reverse their order
// here so the height slope and tangent-space +Y agree after upload.
export function relief(key,n,pixels){
  const tiles=key==='tiles',bay=key.startsWith('bay'),stone=key==='stone'
  const noise=noiseField(n,n+key.length,[[4,.46],[12,.28],[36,.23],[100,.15]])
  const rand=random(321),heights=new Float32Array(n*n)
  const normals=new Uint8Array(n*n*4),surface=new Uint8Array(n*n*4)
  const cols=tiles?12:stone?4:8,rows=tiles?8:cols*2
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*n+x,p=((n-1-y)*n+x)*4
    const grit=noise[i]+(rand()-.5)*.18
    let level,ao=1,rough=.84,wear=1+grit*.14
    if(bay){
      const u=x*256/n,v=(n-1-y)*256/n
      const glass=pixels[p+2]>pixels[p]+8&&pixels[p+1]>pixels[p]+6&&
        u>88&&u<168&&v>=69&&v<175
      const value=pixels[p+1]/255
      level=glass?-.9:value>.72?0:.9+value
      rough=glass?.19:value>.72?.92:.61
      // Store diffuse spill around the frame in the spare blue channel.
      const dx=Math.max(0,Math.abs(u-128)-39),dy=Math.max(0,Math.abs(v-122)-53)
      const frame=Math.exp(-.0018*(dx*dx+dy*dy))
      surface[4*i+2]=255*frame
      ao=glass?.88:1-frame*.29
      if(glass)wear=1
    }else{
      const row=Math.floor(y*rows/n),v=y*rows/n-row
      const u=(x*cols/n+(row%2)*.5)%1
      const edge=Math.min(u,1-u,v,1-v)
      if(tiles){
        const roll=Math.sin(u*Math.PI)
        level=2.5*roll-.9*v+1.2*clamp(Math.min(v,1-v)*13)
        ao=.63+.37*clamp(edge*9)
        rough=.65-roll*.17
        wear*=.83+.17*clamp((1-v)*5)
      }else{
        const bevel=clamp((edge+grit*.021)*9)
        level=1.58*bevel
        ao=.51+.49*bevel
        rough=(stone?.89:.76)+.08*(1-bevel)
      }
    }
    heights[i]=level+grit*(bay?.15:tiles?.47:1.25)
    for(let k=0;k<3;k++)pixels[p+k]*=wear
    surface[4*i]=255*ao
    surface[4*i+1]=255*clamp(rough+grit*.14)
    surface[4*i+3]=255
  }
  for(let i=0;i<heights.length;i++){
    const x=i%n,r=i-x
    const dx=heights[r+(x+n-1)%n]-heights[r+(x+1)%n]
    const dy=heights[(i+heights.length-n)%heights.length]-heights[(i+n)%heights.length]
    const scale=127/Math.sqrt(4+dx*dx+dy*dy)
    normals[i*4]=128+scale*dx
    normals[i*4+1]=128+scale*dy
    normals[i*4+2]=128+scale*2
    normals[i*4+3]=255
  }
  const packed=dataMap(surface,n)
  return {normalMap:dataMap(normals,n),aoMap:packed,roughnessMap:packed}
}

// A small, single-channel light map for street contact. Each footprint
// occludes nearby paving. No screen-space depth pass and no moving noise.
export function streetOcclusion(world,north=-284){
  const n=1024,scale=n/568,depth=284-north,rows=Math.round(depth*scale)
  const data=new Uint8Array(n*rows).fill(255)
  for(const b of world.around(0,north+depth/2,depth/2)){
    if(b.bottom>0)continue
    const left=b.x0*scale+n/2,right=b.x1*scale+n/2
    const back=(b.z0-north)*rows/depth,front=(b.z1-north)*rows/depth
    for(let j=Math.max(0,Math.floor(back-7));j<Math.min(rows,front+7);j++){
      const dz=Math.max(0,back-j-.5,j+.5-front)
      for(let i=Math.max(0,Math.floor(left-7));i<Math.min(n,right+7);i++){
        const dx=Math.max(0,left-i-.5,i+.5-right)
        const ao=1-.72*Math.max(0,1-Math.sqrt(dx*dx+dz*dz)/7)**2
        data[j*n+i]=Math.min(data[j*n+i],255*ao)
      }
    }
  }
  const map=new T.DataTexture(data,n,rows,T.RedFormat)
  map.magFilter=map.minFilter=T.LinearFilter
  map.channel=1
  map.needsUpdate=true
  return map
}
