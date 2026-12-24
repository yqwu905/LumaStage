import * as T from 'three'
import {createModel} from '../../src/model.js'

// A repeatable neutral lighting rig, independent of the workspace UI.
export async function previewPose(result) {
  const model=await createModel()
  const scene=new T.Scene()
  const renderer=new T.WebGLRenderer({antialias:true})
  renderer.setSize(1024,832)
  renderer.setClearColor(0x56616e)
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.16
  const camera=new T.OrthographicCamera(-1.05,1.05,.853,-.853,.01,100)
  camera.position.set(0,.76,5)
  camera.lookAt(0,.76,0)
  const key=new T.DirectionalLight(0xffe7d5,2.6)
  key.position.set(-1,1.5,2.5)
  const edge=new T.DirectionalLight(0xcadcff,2.1)
  edge.position.set(1,.9,-1.2)
  scene.add(model.root,key,edge,new T.HemisphereLight(0xffffff,0xdddbe4,1.45))
  const pos=()=>Object.fromEntries(Object.entries(model.bones).map(([k,b])=>[k,b.getWorldPosition(new T.Vector3()).toArray()]))
  const before=pos()
  model.apply({pose:result.pose})
  const after=pos()
  renderer.render(scene,camera)
  const image=renderer.domElement.toDataURL('image/png')
  renderer.dispose()
  return {image,before,after}
}

