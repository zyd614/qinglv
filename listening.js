"use strict";
const {Buffer}=require("node:buffer");
const {fail}=require("./database");
const {togetherCatalog:{themeSong}}=require("./catalog");

// Only the private, operator-supplied catalog can name a licensed file.
// Neither song recommendations nor URL parameters are accepted as object keys.
function connectLibrary(store,config) {
  store.library=new Map();
  if (!config.LICENSED_MUSIC||!config.MUSIC_CATALOG) return;
  let entries;
  try { entries=JSON.parse(config.MUSIC_CATALOG); } catch { return; }
  if (!Array.isArray(entries)||entries.length>100) return;
  for (const entry of entries) {
    if (!entry||typeof entry.id!=="string"||!/^[a-z0-9-]{1,36}$/.test(entry.id)||
        ![entry.title,entry.artist].every(s=>typeof s==="string"&&s.trim()&&s.length<=60)||
        !Number.isFinite(entry.duration)||entry.duration<1||entry.duration>3600||
        typeof entry.expires!=="string"||!entry.expires.endsWith("Z")||!(Date.parse(entry.expires)>Date.now())) continue;
    const id="lib-"+entry.id;
    store.library.set(id,{id,title:entry.title.trim(),artist:entry.artist.trim(),duration:entry.duration,
      track:"/api/library/"+id,expires:Date.parse(entry.expires)});
  }
}
function licensedSong(store,id) {
  const song=store.library?.get(id);
  return song?.expires>Date.now()?song:null;
}
async function serveLibrary(store,bucket,id,headers,range,recheck) {
  if (!bucket||!licensedSong(store,id)) fail(404,"该曲目未开放。");
  const key="catalog/"+id.slice(4)+".mp3";
  const file=await bucket.head(key);
  if (!file?.size||file.httpMetadata?.contentType!=="audio/mpeg") fail(404,"这首歌暂时无法播放。");
  const size=file.size;
  headers.set("Accept-Ranges","bytes");
  headers.set("Content-Type","audio/mpeg");
  const options={onlyIf:{etagMatches:file.etag}};
  if (range) {
    const parts=/^bytes=(\d*)-(\d*)$/.exec(range);
    const start=parts?.[1]?Number(parts[1]):Math.max(0,size-Number(parts?.[2]));
    const end=parts?.[1]&&parts[2]?Math.min(size-1,Number(parts[2])):size-1;
    if (!Number.isSafeInteger(start)||start>end) {
      headers.set("Content-Range","bytes */"+size);
      return new Response(null,{status:416,headers});
    }
    options.range={offset:start,length:end-start+1};
    headers.set("Content-Range","bytes "+start+"-"+end+"/"+size);
  }
  const result=await bucket.get(key,options);
  recheck();
  if (!result?.body||!licensedSong(store,id)) fail(404,"曲库刚刚更新了，请刷新。");
  headers.set("Content-Length",String(options.range?.length??size));
  return new Response(result.body,{status:range?206:200,headers});
}

// Count consecutive Layer III frames, including variable-bitrate encodings.
const bitrates=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320];
const lowBitrates=[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
function frameAt(bytes,i) {
  if (i+4>bytes.length||bytes[i]!==255||(bytes[i+1]&0xe6)!==0xe2) return 0;
  const version=(bytes[i+1]>>3)&3;
  if (version===1) return 0;
  const rates=version===3?bitrates:lowBitrates;
  const bitrate=rates[bytes[i+2]>>4];
  const hz=[44100,48000,32000][(bytes[i+2]>>2)&3]/[4,0,2,1][version];
  if (!hz||!bitrate) return 0;
  const length=Math.floor((version===3?144000:72000)*bitrate/hz)+((bytes[i+2]>>1)&1);
  return {length,seconds:(version===3?1152:576)/hz};
}
function songFields(body,text) {
  const url=text(body.url,500,true);
  if (url&&(!URL.canParse(url)||new URL(url).protocol!=="https:"))
    fail(400,"请使用有效的 HTTPS 歌曲链接。");
  return {title:text(body.title,60),artist:text(body.artist,60,true),note:text(body.note,180,true),url};
}
function validateTrack(body) {
  if (body.permission!==true) fail(400,"请确认有权与另一半分享这份音频。");
  if (typeof body.audio!=="string"||!body.audio.startsWith("data:audio/mpeg;base64,"))
    fail(400,"请选择 MP3 文件。");
  const bytes=Buffer.from(body.audio.slice(23),"base64");
  if (bytes.length>4194304) fail(413,"音乐文件最大为 4 MiB。");
  let i=0;
  if (bytes.toString("ascii",0,3)==="ID3") {
    for (let j=6;j<10;j++) i=i*128+(bytes[j]&127);
    i+=10;
  }
  let seconds=0;
  while (i<bytes.length) {
    const frame=frameAt(bytes,i);
    if (!frame||i+frame.length>bytes.length) break;
    seconds+=frame.seconds;
    i+=frame.length;
  }
  if (seconds<0.95) fail(400,"无法识别完整的 MP3 音频。");
  if (!Number.isFinite(body.duration)||body.duration<1||body.duration>3600)
    fail(400,"请使用时长在 1 秒到 60 分钟之间的音乐。");
  // The decoder can omit the Xing header and a little encoder padding.
  if (seconds>3600.2||Math.abs(body.duration-seconds)>Math.max(0.25,seconds*0.02))
    fail(400,"音频时长与文件不符，请检查 MP3 文件。");
  return "data:audio/mpeg;base64,"+bytes.toString("base64");
}
function currentRoom(store,space) {
  return store.one("SELECT song,rev,playing,position,changed,actor FROM music_rooms WHERE space_id=? AND changed>?",
    space,Date.now()-86400000)||{song:themeSong.id,rev:0,playing:0,position:0,changed:0,actor:""};
}
function controlRoom(store,user,body) {
  const space=user.space_id;
  const room=currentRoom(store,space);
  if (room.rev!==body.rev) fail(409,"播放状态发生了变化，请按最新进度重试。");
  if (typeof body.song!=="string"||typeof body.playing!=="boolean"||!Number.isFinite(body.position))
    fail(400,"请检查播放设置。");
  const duration=body.song===themeSong.id?themeSong.duration:licensedSong(store,body.song)?.duration??
    store.one(`SELECT json_extract(t.body,'$.duration') AS duration FROM together_log t
      JOIN track_files f ON t.id=f.id WHERE t.kind='song' AND t.id=? AND t.space_id=?`,body.song,space)?.duration;
  if (!duration) fail(404,"这首歌未提供站内音频。");
  if (body.position<0||body.position>duration||body.playing&&body.position===duration)
    fail(400,"播放位置已超出歌曲长度。");
  const now=Date.now();
  store.run(`INSERT INTO music_rooms VALUES(?,?,?,?,?,?,?) ON CONFLICT(space_id) DO UPDATE SET
    song=excluded.song,rev=excluded.rev,playing=excluded.playing,position=excluded.position,changed=excluded.changed,actor=excluded.actor`,
    space,body.song,Math.max(now,room.rev+1),Number(body.playing),body.position,now,user.id);
}
module.exports={currentRoom,controlRoom,validateTrack,songFields,connectLibrary,licensedSong,serveLibrary};
