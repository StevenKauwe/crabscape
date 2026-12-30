// Each project is one independent SQLite database, committed as an atomic
// IndexedDB record. A tab can never overwrite changes from a second editor.
let sql, disk;
export const dbReady=(async()=>{
  if(!window.indexedDB)throw Error('Browser storage is disabled.');
  sql=await window.initSqlJs({locateFile:n=>new URL(n,import.meta.url).href});
  disk=await new Promise((ok,no)=>{
    const req=indexedDB.open('king-ddd-vault',1);
    req.onupgradeneeded=()=>{req.result.createObjectStore('books');req.result.createObjectStore('index')};
    req.onsuccess=()=>ok(req.result); req.onerror=()=>no(req.error);
  })
})();
dbReady.catch(()=>{});
function read(store,key){
  return new Promise((ok,no)=>{
    const rack=disk.transaction(store).objectStore(store);
    const q=key?rack.get(key):rack.getAll();
    q.onsuccess=()=>ok(q.result);
    q.onerror=()=>no(q.error);
  });
}
export async function library(){
  await dbReady;
  return (await read('index')).sort((a,b)=>b.at-a.at);
}
// A bookmark is private to one workbook. Keep it beside the SQLite blob
// under a distinct IDB key. Reading a report never rewrites the workbook,
// changes its revision, or promotes it in the library's save order.
const bookmarkKey=id=>[id,'lastPlan'];
export async function bookmark(id,plan){
  await dbReady;
  return new Promise((ok,no)=>{
    const tx=disk.transaction('books','readwrite'),books=tx.objectStore('books');
    const check=books.getKey(id);
    check.onsuccess=()=>{if(check.result!=null)books.put(plan,bookmarkKey(id))};
    tx.oncomplete=ok;tx.onabort=()=>no(tx.error)
  })
}
export async function load(id){
  await dbReady;
  const [bytes,lastPlan]=await Promise.all([read('books',id),read('books',bookmarkKey(id))]);
  if(!bytes)throw Error('Save no longer exists.');
  const db=new sql.Database(bytes);
  try{
    const [xlsx,cfg,revision]=db.exec('SELECT xlsx, config, revision FROM project')[0].values[0];
    return {id,revision,xlsx,...JSON.parse(cfg),lastPlan};
  }finally{db.close()}
}
export async function remove(id){
  await dbReady;
  await new Promise((ok,no)=>{
    const tx=disk.transaction(['index','books'],'readwrite');
    tx.objectStore('index').delete(id);tx.objectStore('books').delete(id);
    tx.objectStore('books').delete(bookmarkKey(id));
    tx.oncomplete=ok;tx.onabort=()=>no(tx.error)
  })
}
export async function save(id,prev,xlsx,cfg){
  await dbReady;
  const revision=crypto.randomUUID(),db=new sql.Database();
  let bytes;
  try{
    db.run('CREATE TABLE project(xlsx BLOB NOT NULL,config TEXT NOT NULL,revision TEXT NOT NULL)');
    db.run('INSERT INTO project VALUES(?,?,?)',[xlsx,JSON.stringify(cfg),revision]);
    bytes=db.export()
  }finally{db.close()}
  return new Promise((ok,no)=>{
    const tx=disk.transaction(['index','books'],'readwrite');
    tx.oncomplete=()=>ok(revision);
    tx.onabort=()=>no(tx.error||Error('Changed in another tab. Save a copy to keep your edits.'));
    const index=tx.objectStore('index'),get=index.get(id);
    get.onsuccess=()=>{
      if((get.result?.revision??null)!==(prev??null))return tx.abort();
      index.put({id,name:cfg.name,revision,at:Date.now(),size:bytes.length,rows:cfg.rows},id);
      tx.objectStore('books').put(bytes,id)
    }
  })
}
