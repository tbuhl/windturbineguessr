// Shared local-server games. Static hosting falls back to same-browser rooms.
export function randomId() {
  // randomUUID is restricted to secure contexts; plain HTTP on a LAN is not one.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), n=>n.toString(16).padStart(2,'0')).join('');
}
export function newGameCode(){return 'WIND-'+randomId().slice(0,6).toUpperCase();}
export class GameSessions {
  constructor() {
    this.server = false;
    this.key = '';
    this.joinBaseUrl = location.origin;
    this.onKey = () => {};
    this.channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('turbine-guessr-session') : null;
    if (this.channel) this.channel.onmessage = ({data}) => {
      if (data?.type === 'request-key' && this.key) this.channel.postMessage({type:'key',key:this.key});
      if (data?.type === 'key' && typeof data.key === 'string') {this.key=data.key;this.onKey(this.key);}
    };
  }
  async request(path, options) {
    const response = await fetch(path, {cache:'no-store', ...options});
    const data = await response.json();
    if (!response.ok) {const error=new Error(data.error || 'Game server request failed.');error.status=response.status;throw error;}
    return data;
  }
  async initialize() {
    try {const config=await this.request('./runtime-config.json');this.server=config.roomSupport===true;this.key=config.googleMapsKey||'';this.joinBaseUrl=config.joinBaseUrl||location.origin;} catch {}
    return this.key;
  }
  async getKey() {
    if (this.key) return this.key;
    if (this.server) {const config=await this.request('./runtime-config.json');this.key=config.googleMapsKey||'';}
    if (!this.key && this.channel) {this.channel.postMessage({type:'request-key'});await new Promise(resolve=>setTimeout(resolve,500));}
    return this.key;
  }
  async configureKey(key) {
    if (this.server) await this.request('./runtime-config.json',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({googleMapsKey:key})});
    this.key=key;
    this.channel?.postMessage({type:'key',key});
  }
  readRooms() {try{return JSON.parse(localStorage.getItem('tg-rooms'))||{};}catch{return {};}}
  async getRoom(code) {
    if (!this.server) return this.readRooms()[code]||null;
    try {return await this.request(`./api/rooms/${encodeURIComponent(code)}`);} catch(error) {if(error.status===404)return null;throw error;}
  }
  async createRoom(code, rounds, scope='world', {roundSeconds=180,oemFilter=''}={}) {
    if(rounds.some(scene=>scene.checked!==true))throw new Error('The host must approve every location before starting the game.');
    if (this.server) return this.request('./api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,rounds,scope,roundSeconds,oemFilter})});
    const rooms=this.readRooms();
    if (!rooms[code]) {rooms[code]={version:1,code,id:randomId(),scope,roundSeconds,oemFilter,rounds,scores:[]};localStorage.setItem('tg-rooms',JSON.stringify(rooms));}
    return rooms[code];
  }
  async saveScore(room, score) {
    if (this.server) return this.request(`./api/rooms/${encodeURIComponent(room.code)}/scores`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(score)});
    const rooms=this.readRooms(), saved=rooms[room.code];
    if(!saved)return;
    saved.scores=[...saved.scores.filter(s=>s.playerId!==score.playerId),score];
    localStorage.setItem('tg-rooms',JSON.stringify(rooms));
  }
}
