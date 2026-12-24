"use strict";
const {Buffer}=require("node:buffer");
const {fail}=require("./database");

function voiceValue(body) {
  if (!Number.isInteger(body.seconds)||body.seconds<1||body.seconds>60||body.answerDay!==undefined)
    fail(400,"语音留言限 1 至 60 秒，请单独发送。");
  const match=typeof body.voice==="string"&&/^data:audio\/(webm|mp4|ogg);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(body.voice);
  if (!match) fail(400,"不支持这种录音格式。");
  const bytes=Buffer.from(match[2],"base64");
  if (bytes.length>1048576) fail(413,"语音超过 1 MiB，请缩短录音。");
  const header=bytes.subarray(0,4096);
  if (bytes.length<128) fail(400,"录音文件不完整。");
  const ok={
    webm:header.readUInt32BE(0)===0x1a45dfa3&&header.includes("webm")&&header.includes("A_OPUS")&&
      bytes.includes(Buffer.from("1f43b675","hex")),
    mp4:header.toString("ascii",4,8)==="ftyp"&&bytes.includes("mp4a"),
    ogg:header.toString("ascii",0,4)==="OggS"&&header.includes("OpusHead")
  };
  if (!ok[match[1]]) fail(400,"请上传浏览器录制的语音。");
  return body.voice;
}
function serveVoice(bytes,headers,range) {
  headers.set("Accept-Ranges","bytes");
  const length=bytes.length;
  if (!range) {
    headers.set("Content-Length",String(length));
    return new Response(bytes,{headers});
  }
  const match=/^bytes=(\d*)-(\d*)$/.exec(range);
  const start=match?.[1]?Number(match[1]):Math.max(0,length-Number(match?.[2]));
  const end=match?.[1]&&match[2]?Math.min(length-1,Number(match[2])):length-1;
  if (!match || start>end || !Number.isInteger(start)) {
    headers.set("Content-Range","bytes *"+"/"+length);
    return new Response(null,{status:416,headers});
  }
  headers.set("Content-Range",`bytes ${start}-${end}/${length}`);
  headers.set("Content-Length",String(end-start+1));
  return new Response(bytes.subarray(start,end+1),{status:206,headers});
}
function shareStatus(store,user,includePoints=false) {
  if (!user.space_id) fail(403,"请先完成配对。");
  const rows=store.all(`SELECT user_id,lat,lon,expires FROM distance_shares
    WHERE space_id=? AND expires>?`,user.space_id,Date.now());
  const my=rows.find(r=>r.user_id===user.id),other=rows.find(r=>r.user_id!==user.id);
  const result={mine:!!my,other:!!other,expires:my?.expires||0};
  if (my&&other) {
    result.expires=Math.min(my.expires,other.expires);
    if (includePoints) result.points=[my,other].map(r=>[r.lon/10,r.lat/10]);
  }
  return result;
}
function shareAction(store,user,body) {
  if (!user.space_id) fail(403,"请先完成配对。");
  if (body.action==="stop") {
    store.run("DELETE FROM distance_shares WHERE space_id=?",user.space_id);
    return;
  }
  if (body.action!=="share"||body.consent!==true||!Number.isInteger(body.lat)||!Number.isInteger(body.lon)||
      Math.abs(body.lat)>900||Math.abs(body.lon)>1800) fail(400,"请确认是否分享本次大致位置。");
  const now=Date.now();
  store.run("DELETE FROM distance_shares WHERE space_id=? AND expires<=?",user.space_id,now);
  if (store.one("SELECT 1 FROM distance_shares WHERE space_id=? AND user_id=?",user.space_id,user.id))
    fail(409,"请先结束上一次分享。");
  const expires=store.one("SELECT expires FROM distance_shares WHERE space_id=?",user.space_id)?.expires||now+86400000;
  store.run("INSERT INTO distance_shares VALUES(?,?,?,?,?)",user.space_id,user.id,body.lat,body.lon,expires);
}
module.exports={voiceValue,serveVoice,shareStatus,shareAction};
