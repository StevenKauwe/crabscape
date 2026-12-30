// Only the outfit and pose cross the worker boundary.
import {renderKnight} from './host.js?v=measure';
self.onmessage=({data})=>{
  const frame=renderKnight(data).transferToImageBitmap();
  self.postMessage(frame,[frame]);
};
