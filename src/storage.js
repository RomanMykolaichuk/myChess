const dbPromise=new Promise((resolve,reject)=>{
 const request=indexedDB.open('myChess-coach-v1',1);
 request.onupgradeneeded=()=>request.result.createObjectStore('state');
 request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error);
});
export async function get(key,fallback){const db=await dbPromise;return new Promise((resolve,reject)=>{const r=db.transaction('state').objectStore('state').get(key);r.onsuccess=()=>resolve(r.result??fallback);r.onerror=()=>reject(r.error)})}
export async function set(key,value){const db=await dbPromise;return new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').put(value,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}
