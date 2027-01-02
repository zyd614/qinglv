const {randomUUID} = require("node:crypto");
const {fail} = require("./database");
const {togetherCatalog:catalog} = require("./catalog");
const calendarRules=require("./schedule");
const {bumpWish}=require("./wish-details");
const companion=require("./companion-rules");
const {currentRoom,controlRoom,licensedSong}=require("./listening");
const {acceptMedia,checkSpace,retire,unpack}=require("./media");

const chinaDay = (now=Date.now()) => new Date(now+28800000).toISOString().slice(0,10);
const rotation = (day,bank) => (Date.parse(day)/86400000)%bank.length;

function requireValue(test, message="请检查填写的内容。", status=400) {
  if (!test) fail(status,message);
}
function integer(n,min,max) {
  requireValue(Number.isSafeInteger(n) && n>=min && n<=max);
  return n;
}
function choice(value,values) {
  requireValue(values.includes(value));
  return value;
}
function cents(amount) {
  requireValue(typeof amount==="string" && /^\d{1,8}(\.\d{1,2})?$/.test(amount),"金额需为正数，最多两位小数。");
  const [whole,fraction=""]=amount.split(".");
  return integer(Number(whole)*100+Number(fraction.padEnd(2,"0")),1,9999999999);
}

function award(store,user,task,day=chinaDay()) {
  store.run("INSERT OR IGNORE INTO heart_log VALUES(?,?,?,?,?)",
    user.space_id,user.id,day,task,catalog.rewards[task][1]);
}
function capturePhoto(store,user,entry,day) {
  requireValue(day===chinaDay(),"今天的题目已变更，请刷新。",409);
  const subject=catalog.challenges[rotation(day,catalog.challenges)];
  const result=store.run("INSERT OR IGNORE INTO photo_tasks VALUES(?,?,?,?,?)",entry,user.space_id,user.id,day,subject);
  requireValue(result.changes,"今天已提交照片。",409);
  award(store,user,"photo",day);
}

// A link follows the two original photos, including through moderation and
// restore. A replacement photo on the same day must not inherit their links.
function pairTarget(row) {
  if (row.kind==="meet"&&row.status==="done") return "meet:"+row.id;
  if (row.kind==="hundred") return "little:"+row.index;
  if (row.kind==="littledone") return "little:"+row.item;
}
function roomBalance(store,space) {
  const earned=store.one("SELECT coalesce(sum(value),0) AS total FROM heart_log WHERE space_id=?",space).total;
  const costs=store.all("SELECT body FROM together_log WHERE space_id=? AND kind='item'",space)
    .reduce((sum,r)=>sum+JSON.parse(r.body).cost,0);
  return {earned,balance:earned-costs};
}

const letterArrival=row=>row.arriveAt??Date.parse(row.day+"T00:00:00+08:00");
// A timely request stays valid even if the giver fulfills it after the deadline.
const expiredCoupon=(row,day)=>row.status==="issued"&&row.expires&&row.expires<day;

function togetherState(store,data) {
  const space=data.space.id, day=data.prompt.day;
  const now=Date.now(),favorites=new Set();
  // Both the full response and incremental sync use this projection. A recipient
  // cannot tell which surprise is waiting. A sender can only cancel by ID.
  const rows=store.all(`SELECT id,author,kind,body,created,updated FROM together_log
    WHERE space_id=? AND (kind<>'surprise' OR author=? OR json_extract(body,'$.at')<=?)
    ORDER BY created DESC,rowid DESC`,space,data.user.id,now)
    .map(({body,...fields})=>{
      const record=JSON.parse(body);
      if (fields.kind==="surprise") {
        if (record.at>now) return {...fields,at:record.at,sealed:true};
        if (record.photo) record.image="/api/reveals/"+fields.id;
      }
      return {...fields,...record};
    });
  const answered=new Set();
  const quizKey=row=>row.kind==="quiz"?row.day:row.kind==="duelanswer"?row.challenge:null;
  const albumPhotos=new Set(data.dailies.filter(entry=>entry.image).map(entry=>entry.id));
  const diaryIds=new Set(data.dailies.map(entry=>entry.id));
  const leaves=new Map(rows.filter(r=>r.kind==="pairleaf").map(r=>[r.parent,r]));
  const paired=new Set(rows.filter(r=>r.kind==="pairpage"&&leaves.has(r.id)&&r.at<=now).map(r=>r.id));
  const saved=new Set(rows.filter(r=>r.kind==="kept"&&r.author===data.user.id).map(r=>r.target));
  const tracks=new Set(store.all("SELECT id FROM track_files WHERE space_id=?",space).map(r=>r.id));
  for (const row of rows) {
    if (row.kind==="letterstar"&&row.author===data.user.id) favorites.add(row.letter);
    if (row.kind==="song"&&tracks.has(row.id)) row.track="/api/tracks/"+row.id;
    if (row.author===data.user.id&&quizKey(row)) answered.add(quizKey(row));
  }
  for (const row of rows) {
    if (row.kind==="pairpage"||row.kind==="pairleaf") {
      const parent=row.parent||row.id;
      row.sealed=!paired.has(parent);
      row.paired=leaves.has(parent);
      if (row.sealed) { delete row.entry;delete row.note; }
      else if (row.entry&&!diaryIds.has(row.entry)) row.entry="";
    }
    if (row.kind==="gallerywall") row.photos=row.photos.filter(id=>albumPhotos.has(id));
    if (row.kind==="gift"||row.kind==="pairpage") row.kept=saved.has(row.id);
    if (row.kind==="focus") row.status=companion.phase(row,now);
    if (row.kind==="edition"&&!albumPhotos.has(row.cover)) row.cover="";
    if (row.kind==="chapter") {
      if (!diaryIds.has(row.entry)) row.entry="";
      if (row.picks) row.picks=row.picks.filter(id=>albumPhotos.has(id));
    }
    if (row.kind==="littlenote"&&!albumPhotos.has(row.photo)) row.photo="";
    if (row.kind==="trip") {
      // Older trips stored just the cover. Hide moderated photos without changing the stored itinerary.
      row.photos=(row.photos||[row.photo]).filter(id=>albumPhotos.has(id));
      row.photo=row.photos[0]||"";
    }
    if (row.kind==="photobook") {
      row.photos=row.photos.filter(id=>albumPhotos.has(id));
      if (!row.photos.includes(row.cover)) row.cover=row.photos[0]||"";
    }
    if (row.kind==="coupon"&&expiredCoupon(row,day)) row.status="expired";
    if (row.kind==="letter") {
      // Original date-only records remain readable from midnight, including past deliveries.
      const legacy=row.arriveAt===undefined;
      row.arriveAt=letterArrival(row);
      row.ready=row.arriveAt<=now;
      row.starred=favorites.has(row.id);
      if (!row.ready||(!legacy&&!row.opened&&row.author!==data.user.id)) {
        delete row.content;
        delete row.photo;
        if (row.blind) delete row.title;
      }
    }
    if (row.kind==="gift" && !row.opened && row.author!==data.user.id) {
      delete row.content;
      delete row.title;
    }
    // Only reveal another player's sheet once the viewer has submitted their own.
    if (quizKey(row)&&!answered.has(quizKey(row))) {
      delete row.answer;
      delete row.guess;
      delete row.reason;
    }
  }
  const photos=store.all("SELECT entry_id AS id,day,subject,author FROM photo_tasks WHERE space_id=? ORDER BY day DESC,author",space)
    .filter(photo=>albumPhotos.has(photo.id));
  const photoDays=new Map(photos.map(p=>[p.id,p.day]));
  const completed=new Set(rows.map(pairTarget).filter(Boolean));
  const tasks=store.all("SELECT author,task FROM heart_log WHERE space_id=? AND day=?",space,day);
  const growth=store.all(`SELECT task,count(*) AS n FROM heart_log WHERE space_id=? AND task IN ('water','feed','brush','playcat') GROUP BY task`,space);
  const turns=store.all(`SELECT kind FROM game_tables WHERE space_id=? AND json_extract(data,'$.winner')=''
    AND json_extract(data,'$.turn')=?`,space,data.user.id).map(row=>row.kind);
  const library=[...(store.library?.values()||[])].filter(s=>s.expires>now);
  const songs=new Set([catalog.themeSong.id,...library.map(s=>s.id),...rows.filter(r=>r.kind==="song").map(r=>r.id)]);
  return {rows:rows.filter(r=>r.kind!=="kept"&&r.kind!=="letterstar"&&(r.kind!=="availability"||r.expires>now)&&
      (!["quietprefs","noticed"].includes(r.kind)||r.author===data.user.id)&&
      (r.kind!=="pairlink"||(completed.has(r.target)&&r.photos.every(id=>photoDays.get(id)===r.day)))&&
      (r.kind!=="photocomment"||albumPhotos.has(r.photo))&&
      (!["songnote","songlike"].includes(r.kind)||songs.has(r.song))),
    ...(library.length?{library}:{}),radio:currentRoom(store,space),photos,tasks,turns,...roomBalance(store,space),growth:Object.fromEntries(growth.map(r=>[r.task,r.n])),
    quiz:rotation(day,catalog.quiz),subject:catalog.challenges[rotation(day,catalog.challenges)]};
}

function togetherAction(store,user,kind,b,{text,dateValue,uploaded,song}) {
  const {one,run}=store;
  const space=user.space_id, me=user.id, now=Date.now(), day=chinaDay(now);
  requireValue(space,"请先完成配对。",403);
  const date=value=>dateValue(value,true);
  const optional=value=>text(value,180,true);
  const title=()=>text(b.title,60);
  const id=()=>text(b.id,48);
  const mine=r=>requireValue(r.author===me,"只能操作自己添加的内容。",403);
  const current=()=>requireValue(b.day===day,"日期已切换，请刷新。",409);
  const task=name=>award(store,user,name,day);
  const sharedPhoto=value=>{
    const key=text(value,48);
    requireValue(one("SELECT 1 FROM entries WHERE id=? AND space_id=? AND kind='dailies' AND image<>''",key,space),
      "照片已不可用，请重新选择。",404);
    return key;
  };
  function selectedPhotos(values,optional=false) {
    requireValue(Array.isArray(values)&&values.length<=100&&(optional||values.length>0),"每次可选择 1 至 100 张照片。");
    const ids=[...new Set(values.map(value=>text(value,48)))];
    if (ids.length) {
      const found=one(`SELECT count(*) AS n FROM entries WHERE space_id=? AND kind='dailies' AND image<>''
        AND id IN (SELECT value FROM json_each(?))`,space,JSON.stringify(ids));
      requireValue(found.n===ids.length,"照片已不可用，请重新选择。",404);
    }
    return ids;
  }
  const quizAnswer=count=>({
    answer:integer(b.answer,1,count),
    guess:b.guess==null?null:integer(b.guess,1,count),
    reason:text(b.reason,120,true)
  });
  function switchSeason(item) {
    if (!catalog.seasons.includes(item)) return;
    run(`UPDATE together_log SET body=json_set(body,'$.visible',json('false'))
      WHERE space_id=? AND kind='item' AND tag IN ('winter','autumn','spring','summer') AND tag<>?`,space,item);
  }
  const owns=key=>one("SELECT id FROM together_log WHERE space_id=? AND kind='item' AND tag=?",space,key);
  const get=(key,expected)=>{
    const row=one("SELECT id,author,kind,body FROM together_log WHERE space_id=? AND id=?",space,key);
    requireValue(row && (!expected || row.kind===expected),"找不到这条记录。",404);
    return {...row,...JSON.parse(row.body)};
  };
  const put=(type,record,tag=null)=>{
    const key=randomUUID();
    const result=run("INSERT OR IGNORE INTO together_log VALUES(?,?,?,?,?,?,?,?)",
      key,space,me,type,tag,JSON.stringify(record),now,now);
    requireValue(result.changes,"已记录，请刷新查看。",409);
    return key;
  };
  const update=(row,fields)=>run("UPDATE together_log SET body=?,updated=? WHERE id=? AND space_id=?",
    JSON.stringify({...JSON.parse(row.body),...fields}),now,row.id,space);
  function littleItem(value) {
    const key=text(value,48);
    if (!/^(0|[1-9]\d?)$/.test(key)) return {key,title:get(key,"littleidea").title,kind:"littledone"};
    const index=Number(key);
    return {key,index,title:catalog.hundredGroups[Math.floor(index/10)][1].split("|")[index%10],kind:"hundred"};
  }
  function markLittle(item,checked,expected) {
    const old=one("SELECT id FROM together_log WHERE space_id=? AND kind=? AND tag=?",space,item.kind,item.key);
    if (checked===true) {
      if (old) return;
      if (item.kind==="hundred") {
        put("hundred",{index:item.index,day},item.key);
        task("hundred");
      } else put("littledone",{item:item.key,day},item.key);
    } else {
      requireValue(checked===false);
      if (expected) requireValue(old?.id===expected,"完成记录已变化，请刷新后再试。",409);
      if (old) run("DELETE FROM together_log WHERE space_id=? AND id=?",space,old.id);
    }
  }
  function revise(tag,fields) {
    const row=one("SELECT id,author,body FROM together_log WHERE space_id=? AND kind=? AND tag=?",space,kind,tag);
    const before=row?JSON.parse(row.body):{rev:0};
    const rev=before.rev;
    requireValue(b.rev===rev,"另一端刚刚修改过，请重新载入后再编辑。",409);
    if (kind==="chapter"||kind==="edition") {
      // Selecting a photo must not transfer authorship of the existing margin note.
      if (kind==="chapter"&&before.picks&&!fields.picks) fields.picks=before.picks;
      const keys=kind==="chapter"?["note","entry","picks"]:["title","cover","style"];
      fields.writers={};
      for (const key of keys) {
        const changed=key==="picks"?JSON.stringify(fields.picks)!==JSON.stringify(before.picks):fields[key]!==before[key];
        fields.writers[key]=changed?me:
          before.writers?.[key]??(rev===1?row.author:null);
      }
    }
    if (row) update(row,{...fields,rev:rev+1});
    else put(kind,{...fields,rev:1},tag);
  }
  switch(kind) {
    case "surprise": {
      const at=integer(b.at,now+1,now+3660*86400000);
      const format=choice(b.format,["note","photo","cover"]);
      const note=text(b.note,600,format!=="note");
      requireValue(format==="note"?!uploaded:!!uploaded,"请检查照片和惊喜类型。");
      if (format==="cover") {
        requireValue(chinaDay(at)>day,"封面从明天起生效。");
        requireValue(!one(`SELECT 1 FROM together_log WHERE space_id=? AND kind='surprise' AND author=?
          AND json_extract(body,'$.format')='cover' AND json_extract(body,'$.day')=?`,space,me,chinaDay(at)),
          "那天的封面已经准备好了。",409);
      }
      const key=put(kind,{at,day:chinaDay(at),format,note,photo:!!uploaded});
      if (uploaded) {
        checkSpace(store,space,unpack(uploaded).size);
        acceptMedia(store,uploaded);
        run("INSERT INTO reveal_files VALUES(?,?,?)",key,space,uploaded);
      }
      break;
    }
    case "cancelreveal": {
      const r=get(id(),"surprise");
      mine(r);
      requireValue(now<r.at,"惊喜已送达，不能再撤回。",409);
      retire(store,one("SELECT image FROM reveal_files WHERE id=? AND space_id=?",r.id,space)?.image);
      run("DELETE FROM together_log WHERE id=? AND space_id=?",r.id,space);
      break;
    }
    case "surprisereply": {
      const row=get(id(),"surprise");
      requireValue(row.at<=now,"惊喜尚未送达。",404);
      requireValue(row.author!==me,"只能回应对方送来的惊喜。",403);
      put(kind,{parent:row.id,note:text(b.note,240)},row.id);
      break;
    }
    case "pairpage":
    case "pairleaf": {
      const root=kind==="pairleaf"?get(id(),"pairpage"):null;
      if (root) requireValue(root.author!==me,"请等对方留下另一页。",403);
      const format=root?.format||choice(b.format,["moment","secret","capsule"]);
      const entry=text(b.entry,48,format!=="moment");
      if (entry) requireValue(one("SELECT id FROM entries WHERE id=? AND space_id=? AND kind='dailies'",entry,space),"日常已不可用。",404);
      const note=text(b.note,480,format==="moment");
      if (root) {
        requireValue(!one("SELECT id FROM together_log WHERE space_id=? AND kind='pairleaf' AND tag=?",space,root.id),"对方已经提交。",409);
        if (format==="moment") requireValue(one("SELECT 1 FROM entries WHERE id=? AND space_id=? AND kind='dailies'",root.entry,space),
          "对方选的日常已不可用，请等对方恢复日常或撤回重选。",409);
        put(kind,{entry,note,parent:root.id},root.id);
      } else {
        const at=format==="capsule"?integer(b.at,now+1,now+3660*86400000):0;
        const label=format==="moment"?text(b.label,100):format==="secret"?"双向秘密":"时光胶囊";
        const target=format==="moment"?date(b.day):chinaDay(at||now);
        const page={format,at,label,day:target,entry,note};
        // The two browsers can start from the same empty shelf. Keep one
        // invitation per occurrence, never publish a competing draft as a reply.
        if (format==="moment"&&b.event) {
          const key=text(b.event,48);
          const event=key.startsWith("birthday:")?one(`SELECT u.name||'的生日' AS title,u.birthday AS day,1 AS annual
            FROM members m JOIN users u ON m.user_id=u.id
            WHERE m.space_id=? AND m.active=1 AND u.id=? AND u.birthday<>''`,space,key.slice(9)):get(key,"event");
          requireValue(event&&event.title===label&&calendarRules.matches({...event,repeat:event.annual?"yearly":"none"},target),
            "纪念日已更改，请重新选择。",409);
          page.event=key;
        }
        put(kind,page,format==="moment"?target+"/"+(page.event?"event/"+page.event:"label/"+label):null);
      }
      break;
    }
    case "unsealwithdraw": {
      const r=get(id(),"pairpage");
      const other=one("SELECT id,author FROM together_log WHERE space_id=? AND kind='pairleaf' AND tag=?",space,r.id);
      requireValue(!other||r.at>now,"已经揭晓，不能再撤回。",409);
      if (other?.author===me) run("DELETE FROM together_log WHERE space_id=? AND id=?",space,other.id);
      else {
        mine(r);
        run("DELETE FROM together_log WHERE space_id=? AND (id=? OR (kind='pairleaf' AND tag=?))",space,r.id,r.id);
      }
      break;
    }
    case "kept": {
      const r=get(id());
      requireValue(r.kind==="gift"&&r.opened||r.kind==="pairpage"&&r.at<=now&&
        one("SELECT 1 FROM together_log WHERE space_id=? AND kind='pairleaf' AND tag=?",space,r.id),"请先打开再珍藏。",409);
      const tag=me+":"+r.id;
      if (b.save===true) {
        if (!one("SELECT 1 FROM together_log WHERE space_id=? AND kind='kept' AND tag=?",space,tag)) put(kind,{target:r.id},tag);
      } else {
        requireValue(b.save===false);
        run("DELETE FROM together_log WHERE space_id=? AND kind='kept' AND tag=? AND author=?",space,tag,me);
      }
      break;
    }
    case "gallerywall": {
      const photos=selectedPhotos(b.photos,true);
      requireValue(photos.length<=6,"照片墙最多放六张。");
      const style=choice(b.style,["oak","blue","clay"]);
      const souvenir=text(b.souvenir,48,true);
      if (souvenir) {
        const r=get(souvenir);
        requireValue(r.kind==="gift"&&r.opened||r.kind==="meet"&&r.status==="done"||r.kind==="coupon"&&r.status==="used","请选择已完成的纪念品。",409);
      }
      revise("shared",{photos,style,souvenir});
      break;
    }
    case "gardenseed": {
      const previous=one("SELECT id FROM together_log WHERE space_id=? AND kind='gardenseed' ORDER BY created DESC,rowid DESC LIMIT 1",space);
      if (previous) requireValue(one("SELECT count(*) AS n FROM together_log WHERE space_id=? AND kind='gardenwater' AND json_extract(body,'$.seed')=?",space,previous.id).n>=6,"这棵植物还在长大。",409);
      put(kind,{name:text(b.name,16),species:choice(b.species,["柠檬","番茄","薄荷"]),day});
      break;
    }
    case "gardenwater": {
      const seed=get(id(),"gardenseed");
      requireValue(one("SELECT count(*) AS n FROM together_log WHERE space_id=? AND kind='gardenwater' AND json_extract(body,'$.seed')=?",space,seed.id).n<6,"已经成熟，可以种下一棵了。",409);
      put(kind,{seed:seed.id,day},seed.id+me+day);
      break;
    }
    case "layout": {
      const positions={};
      requireValue(b.positions&&typeof b.positions==="object"&&!Array.isArray(b.positions));
      for (const [key,pos] of Object.entries(b.positions)) {
        requireValue(Object.hasOwn(catalog.furniture,key)&&pos&&typeof pos.flip==="boolean");
        if (Object.hasOwn(catalog.items,key)) requireValue(owns(key),"请先解锁这件家具。",403);
        const margin=catalog.furniture[key][3];
        positions[key]={x:integer(pos.x,margin,800-margin),y:integer(pos.y,310,key==="rug"?395:433),flip:pos.flip};
      }
      revise("shared",{positions});
      break;
    }
    case "homenote": {
      current();
      const note=text(b.note,120,true);
      const previous=one("SELECT id,body FROM together_log WHERE space_id=? AND kind='homenote' AND author=? AND tag=?",space,me,me+day);
      if (!note) {
        requireValue(previous&&JSON.parse(previous.body).rev===b.rev,"便签已经更改，请刷新后重试。",409);
        run("DELETE FROM together_log WHERE space_id=? AND (id=? OR (kind='homereply' AND tag=?))",space,previous.id,previous.id);
      } else revise(me+day,{day,note});
      break;
    }
    case "homereply": {
      const parent=get(id(),"homenote");
      requireValue(parent.author!==me,"只能回复对方的便签。",403);
      requireValue(parent.rev===b.sourceRev,"便签已经修改，请重新查看。",409);
      const old=one("SELECT id,author,body FROM together_log WHERE space_id=? AND kind='homereply' AND tag=?",space,parent.id);
      if (old) mine(old);
      const rev=old?JSON.parse(old.body).rev:0;
      requireValue((old?.id||"")===(b.replyId??"")&&rev===b.rev,"这条回复已经更新，请重新查看。",409);
      if (b.remove===true) {
        requireValue(old,"这条回复已不存在。",404);
        run("DELETE FROM together_log WHERE space_id=? AND id=?",space,old.id);
      } else {
        const fields={entry:parent.id,day:parent.day,sourceRev:parent.rev,note:text(b.note,120),rev:rev+1};
        if (old) update(old,fields);
        else put(kind,fields,parent.id);
      }
      break;
    }
    case "noticed": {
      // Merge per-event receipts so another device cannot roll back an acknowledgement.
      requireValue(Array.isArray(b.ids)&&b.ids.length>0&&b.ids.length<=60&&
        b.ids.every(id=>typeof id==="string"&&/^[a-f0-9-]{36}:[0-9]{1,16}$/.test(id)));
      const record=one("SELECT id,body FROM together_log WHERE space_id=? AND kind='noticed' AND author=?",space,me);
      const old=record?JSON.parse(record.body).ids:[];
      const ids=[...new Set([...b.ids,...old])].slice(0,240);
      if (record) update(record,{ids});
      else put(kind,{ids},me);
      break;
    }
    case "housework": {
      current();
      put(kind,{day,chore:choice(b.chore,catalog.chores)},me+day);
      task(kind);
      break;
    }
    case "edition": case "chapter": case "epilogue": {
      const year=integer(b.year,1900,9999);
      if (kind==="epilogue") {
        revise(me+year,{year,note:optional(b.note)});
        break;
      }
      const chapter=kind==="chapter";
      const month=chapter?integer(b.month,1,12):null;
      const period=String(year)+(chapter?"-"+String(month).padStart(2,"0"):"");
      const key=text(chapter?b.entry:b.cover,48,true);
      if (key!=="") {
        const diary=one("SELECT created_at,image<>'' AS photo FROM entries WHERE space_id=? AND id=? AND kind='dailies'",space,key);
        requireValue(diary&&chinaDay(diary.created_at).startsWith(period)&&(chapter||diary.photo),"请重新选择这一时段的日常。");
      }
      if (chapter) {
        const fields={year,month,entry:key,note:text(b.note,80,true)};
        if (b.picks!==undefined) {
          requireValue(Array.isArray(b.picks)&&b.picks.length<=3,"每月最多挑三张照片。");
          fields.picks=b.picks.map(id=>text(id,48));
          requireValue(new Set(fields.picks).size===fields.picks.length,"请勿重复选择照片。");
          for (const id of fields.picks) {
            const entry=one("SELECT created_at FROM entries WHERE id=? AND space_id=? AND kind='dailies' AND image<>''",id,space);
            requireValue(entry&&chinaDay(entry.created_at).startsWith(period),"请重新选择这个月的照片。");
          }
        }
        revise(period,fields);
      }
      else revise(period,{year,title:text(b.title,18),cover:key,style:choice(b.style,["linen","sea","tea"])});
      break;
    }
    case "pinbadge": {
      const badge=text(b.badge,36,true);
      if (badge) {
        const data=store.state(me);
        data.together=togetherState(store,data);
        requireValue(require("./badge-rules")(data).some(r=>r.key===badge&&r.earned),"请选择已点亮的徽章。");
      }
      revise(me,{badge});
      break;
    }
    case "mood": {
      const target=b.day===undefined?day:date(b.day),tag=me+target;
      requireValue(target<=day,"还不能记录未来的心情。");
      if (b.today!==undefined) requireValue(b.today===day,"日期已切换，请刷新。",409);
      requireValue(b.mood===""||catalog.moodChoices.includes(b.mood),"请选择心情。");
      const row=one("SELECT id,body FROM together_log WHERE space_id=? AND kind='mood' AND tag=?",space,tag);
      const old=row?JSON.parse(row.body):{};
      // Older quick buttons send just the mood. Preserve their same-day shortcut.
      if (["id","rev","day","note","need","today"].some(k=>Object.hasOwn(b,k))) {
        // Legacy clears left an empty row. It has no visible entry to edit.
        const visibleId=old.mood?row.id:"";
        requireValue(visibleId===(b.id??"")&&(old.rev||0)===b.rev,"这天的心情已变更，请刷新后再编辑。",409);
      }
      if (!b.mood) {
        if (row) run("DELETE FROM together_log WHERE space_id=? AND (id=? OR (kind='moodreply' AND tag=?))",space,row.id,row.id);
      } else {
        const fields={day:target,mood:b.mood,rev:(old.rev||0)+1,
          note:b.note===undefined?old.note||"":text(b.note,180,true),
          need:b.need===undefined?old.need||"":choice(b.need,["",...catalog.moodNeeds])};
        if (row) update(row,fields);
        else put(kind,fields,tag);
      }
      if (target===day) run("UPDATE users SET mood=? WHERE id=?",b.mood,me);
      break;
    }
    case "moodreply": {
      const entry=get(id(),"mood");
      requireValue(entry.author!==me,"只能回应对方的心情。",403);
      requireValue(entry.mood&&(entry.rev||0)===b.sourceRev,"这天的心情已变更，请刷新后再回应。",409);
      const prior=one("SELECT id,author,body FROM together_log WHERE space_id=? AND kind='moodreply' AND tag=?",space,entry.id);
      if (prior) mine(prior);
      const rev=prior?JSON.parse(prior.body).rev:0;
      requireValue((prior?.id||"")===(b.replyId??"")&&rev===b.rev,"回应已更新，请刷新。",409);
      if (b.remove===true) {
        requireValue(prior,"没有可撤回的回应。",404);
        run("DELETE FROM together_log WHERE space_id=? AND id=?",space,prior.id);
        break;
      }
      const fields={entry:entry.id,day:entry.day,gesture:choice(b.gesture,catalog.moodGestures),
        note:optional(b.note),sourceRev:b.sourceRev,rev:rev+1,seen:false};
      if (prior) update(prior,fields);
      else put(kind,fields,entry.id);
      break;
    }
    case "moodseen": {
      const reply=get(id(),"moodreply");
      mine(get(reply.entry,"mood"));
      requireValue(reply.rev===b.rev,"回应已更新，请刷新。",409);
      if (!reply.seen) update(reply,{seen:true});
      break;
    }
    case "checkin":
    case "goodnight": {
      current();
      const note=text(b.note,kind==="checkin"?80:180,kind==="checkin");
      if (!b.id) {
        put(kind,{day,note,rev:1},me+day);
      } else {
        const old=get(id(),kind);
        mine(old);
        requireValue(old.day===day&&old.rev===b.rev,"内容已更新或已跨天，请刷新后查看。",409);
        update(old,{note,rev:old.rev+1});
      }
      break;
    }
    case "availability": {
      const old=one("SELECT id,body FROM together_log WHERE space_id=? AND kind='availability' AND tag=?",space,me);
      const revision=old?JSON.parse(old.body):null;
      requireValue((revision?.expires>now?revision.token:"")===b.token,"状态已更新，请刷新后重试。",409);
      if (b.signal==="") {
        if (old) run("DELETE FROM together_log WHERE space_id=? AND id=?",space,old.id);
        break;
      }
      requireValue(one("SELECT visible FROM appearance WHERE id=?",me)?.visible!==0,"请先开启在线状态。",403);
      const fields={signal:choice(b.signal,companion.signals),expires:now+7200000,token:randomUUID()};
      if (old) update(old,fields);
      else put(kind,fields,me);
      break;
    }
    case "focus": {
      if (b.action==="invite") {
        const pending=one(`SELECT 1 FROM together_log WHERE space_id=? AND kind='focus' AND
          ((json_extract(body,'$.status')='waiting' AND json_extract(body,'$.expires')>?) OR
          (json_extract(body,'$.status')='active' AND json_extract(body,'$.ends')>?)) LIMIT 1`,space,now,now);
        requireValue(!pending,"已经有一份邀请或正在进行的陪伴。",409);
        put(kind,{activity:choice(b.activity,companion.activities),minutes:choice(b.minutes,companion.lengths),
          status:"waiting",expires:now+600000,rev:1});
        break;
      }
      const row=get(id(),kind),phase=companion.phase(row,now);
      requireValue(row.rev===b.rev,"陪伴状态已更新，请刷新查看。",409);
      if (b.action==="end") {
        requireValue(phase==="active","这次陪伴已经结束或尚未开始。",409);
        update(row,{status:"ended",ends:now,rev:row.rev+1});
        break;
      }
      requireValue(phase==="waiting","邀请已处理或过期。",409);
      if (b.action==="cancel") {
        mine(row);
        update(row,{status:"cancelled",rev:row.rev+1});
      } else {
        requireValue(row.author!==me,"请让对方答复邀请。",403);
        choice(b.action,["accept","decline"]);
        const result=b.action==="accept"?{status:"active",started:now,ends:now+row.minutes*60000}:{status:"declined"};
        update(row,{...result,rev:row.rev+1});
      }
      break;
    }
    case "kiss":
      put(kind,b.effect==="touch"?{effect:"touch",message:"轻轻碰了碰你",reply:""}:b.effect==="star"?{effect:"star",message:"给你摘了一颗星星",reply:""}:{message:optional(b.message)||"想你了",reply:""});
      task(kind);
      break;
    case "hug": {
      const r=get(id(),"kiss");
      requireValue(r.author!==me,"请让另一半回应。",403);
      requireValue(!r.reply,"已经回应过。",409);
      update(r,{reply:text(b.reply,80)});
      break;
    }
    case "letter": {
      const fields={title:title(),content:text(b.content,2000)};
      if (b.delivery===undefined) {
        const target=date(b.day);
        requireValue(target>day,"请选择明天或之后的日期。");
        put(kind,{...fields,day:target});
        break;
      }
      const immediate=choice(b.delivery,["now","later"])==="now";
      const target=immediate?day:date(b.day);
      if (!immediate) requireValue(typeof b.time==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(b.time),"请选择有效的投递时间。");
      const arriveAt=immediate?now:Date.parse(`${target}T${b.time}:00+08:00`);
      requireValue(immediate||arriveAt>now,"投递时间已过，请调整时间或选择立即寄出。");
      const photo=text(b.photo,48,true),replyTo=text(b.replyTo,48,true);
      if (photo) requireValue(one("SELECT 1 FROM entries WHERE id=? AND space_id=? AND kind='dailies' AND image<>''",photo,space),
        "请选择当前相册中的照片。");
      if (replyTo) {
        const original=get(replyTo,kind);
        requireValue(original.author!==me,"只能回复对方的信。",403);
        requireValue(letterArrival(original)<=now&&original.opened,"拆信后才能回信。",409);
      }
      put(kind,{...fields,day:target,arriveAt,photo,replyTo,blind:b.blind===true,
        paper:choice(b.paper,Object.keys(catalog.stationery)),opened:0});
      break;
    }
    case "openletter": {
      const row=get(id(),"letter");
      requireValue(row.author!==me,"只有收信人可以拆信。",403);
      requireValue(letterArrival(row)<=now,"还没到投递时间。",409);
      if (!row.opened) update(row,{opened:now});
      break;
    }
    case "recallletter": {
      const row=get(id(),"letter");
      mine(row);
      requireValue(letterArrival(row)>now&&!row.opened,"已送达的信无法撤回。",409);
      run("DELETE FROM together_log WHERE space_id=? AND id=?",space,row.id);
      break;
    }
    case "letterstar": {
      const row=get(id(),"letter");
      requireValue(letterArrival(row)<=now&&(row.author===me||row.opened),"读信后才能珍藏。",409);
      const tag=row.id+":"+me;
      requireValue(typeof b.starred==="boolean");
      if (b.starred) {
        if (!one("SELECT 1 FROM together_log WHERE kind=? AND space_id=? AND tag=?",kind,space,tag))
          put(kind,{letter:row.id},tag);
      } else run("DELETE FROM together_log WHERE kind=? AND space_id=? AND tag=?",kind,space,tag);
      break;
    }
    case "gift": {
      const target=date(b.day);
      requireValue(target>=day,"请选择今天或之后的日期。");
      put(kind,{title:title(),content:text(b.content,600),day:target,
        wrap:choice(b.wrap,["rose","sea","sun"]),opened:0});
      break;
    }
    case "unwrap": {
      const row=get(id(),"gift");
      requireValue(row.author!==me,"请让收礼人拆开礼物。",403);
      requireValue(!row.opened&&row.day<=day,"礼物还没到拆封日或已经拆开了。",409);
      update(row,{opened:now});
      break;
    }
    case "giftreply": {
      const gift=get(id(),"gift");
      requireValue(gift.author!==me,"只有收礼人可以回信。",403);
      requireValue(gift.opened,"请先拆开礼物。",409);
      put(kind,{gift:gift.id,content:text(b.content,400)},gift.id);
      break;
    }
    case "quietprefs": {
      requireValue(Array.isArray(b.muted)&&b.muted.length<=Object.keys(catalog.quietOptions).length&&
        b.muted.every(key=>typeof key==="string"&&Object.hasOwn(catalog.quietOptions,key)));
      const start=b.start||"",end=b.end||"";
      const clock=v=>typeof v==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
      requireValue((!start&&!end)||(clock(start)&&clock(end)&&start!==end),"请设置不同的起止时间。");
      revise(me,{muted:[...new Set(b.muted)],...(start?{start,end}:{}),...(b.pulse===true?{pulse:true}:{})});
      break;
    }
    case "withdraw": {
      const row=get(id(),"gift");
      mine(row);
      requireValue(!row.opened,"对方已经拆开了这份礼物。",409);
      run("DELETE FROM together_log WHERE id=? AND space_id=?",row.id,space);
      break;
    }
    case "quiz": {
      current();
      const index=rotation(day,catalog.quiz);
      put(kind,{day,index,...quizAnswer(catalog.quiz[index].length-1)},me+day);
      task("quiz");
      break;
    }
    case "challenge": {
      requireValue(Array.isArray(b.options)&&b.options.length>=2&&b.options.length<=4,"请提供 2 到 4 个选项。");
      const options=b.options.map(value=>text(value,40));
      requireValue(new Set(options.map(v=>v.normalize("NFKC").toLowerCase())).size===options.length,"选项不能重复。");
      const sheet=quizAnswer(options.length);
      const key=put(kind,{day,title:text(b.title,100),options});
      put("duelanswer",{challenge:key,...sheet},key+":"+me);
      break;
    }
    case "duelanswer": {
      const row=get(id(),"challenge");
      requireValue(row.author!==me,"你已经在出题时作答了。",403);
      put(kind,{challenge:row.id,...quizAnswer(row.options.length)},row.id+":"+me);
      break;
    }
    case "cancelchallenge": {
      const row=get(id(),"challenge");
      mine(row);
      requireValue(!one(`SELECT 1 FROM together_log WHERE space_id=? AND kind='duelanswer'
        AND author<>? AND json_extract(body,'$.challenge')=?`,space,me,row.id),"双方已作答，不能撤回。",409);
      run("DELETE FROM together_log WHERE space_id=? AND kind='duelanswer' AND tag=?",space,row.id+":"+me);
      run("DELETE FROM together_log WHERE space_id=? AND id=?",space,row.id);
      break;
    }
    case "dateidea":
      put(kind,{title:title(),detail:text(b.detail,130),place:choice(b.place,catalog.ideaPlaces),
        cost:integer(b.cost,0,9999),minutes:integer(b.minutes,5,1440)});
      break;
    case "datechoice": {
      // Keep references, never a second copy of anyone's idea or note.
      if (b.action==="send") {
        requireValue(Array.isArray(b.ideas)&&b.ideas.length>=2&&b.ideas.length<=3,"选两到三个点子。");
        const ideas=b.ideas.map(v=>text(v,48));
        requireValue(new Set(ideas).size===ideas.length,"请选不同的点子。");
        for (const key of ideas) if (!catalog.ideas.some(q=>q.id===key)) get(key,"dateidea");
        requireValue(!one(`SELECT id FROM together_log WHERE space_id=? AND kind='datechoice'
          AND json_extract(body,'$.status') IN ('waiting','picked')`,space),"先处理上一组约会点子。",409);
        put(kind,{ideas,status:"waiting",rev:1});
      } else {
        const row=get(id(),kind);
        requireValue(row.rev===b.rev&&["waiting","picked"].includes(row.status),"这组点子已经更新了。",409);
        if (b.action==="close") update(row,{status:"closed",rev:row.rev+1});
        else {
          requireValue(b.action==="pick"&&row.status==="waiting","已经选过了。",409);
          requireValue(row.author!==me,"留给对方选择吧。",403);
          requireValue(row.ideas.includes(b.idea),"请选择这次收到的点子。");
          if (!catalog.ideas.some(q=>q.id===b.idea)) get(b.idea,"dateidea");
          update(row,{status:"picked",choice:b.idea,rev:row.rev+1});
        }
      }
      break;
    }
    case "ideavote": {
      const idea=id();
      if (!catalog.ideas.some(item=>item.id===idea)) get(idea,"dateidea");
      requireValue(typeof b.wanted==="boolean");
      const tag=idea+":"+me;
      if (!b.wanted) run("DELETE FROM together_log WHERE space_id=? AND kind=? AND tag=?",space,kind,tag);
      else if (!one("SELECT 1 FROM together_log WHERE space_id=? AND kind=? AND tag=?",space,kind,tag))
        put(kind,{idea},tag);
      break;
    }
    case "dropidea": {
      const row=get(id(),"dateidea");
      mine(row);
      requireValue(!one(`SELECT t.id FROM together_log t, json_each(t.body,'$.ideas') i
        WHERE t.space_id=? AND t.kind='datechoice' AND json_extract(t.body,'$.status') IN ('waiting','picked')
        AND i.value=?`,space,row.id),"请先结束共选再删除点子。",409);
      run(`DELETE FROM together_log WHERE space_id=? AND kind='ideavote'
        AND json_extract(body,'$.idea')=?`,space,row.id);
      run("DELETE FROM together_log WHERE space_id=? AND id=?",space,row.id);
      break;
    }
    case "photobook": {
      const photos=selectedPhotos(b.photos??[],true);
      put(kind,{title:title(),note:optional(b.note),photos,cover:photos[0]||""});
      break;
    }
    case "bookedit":
    case "bookdelete": {
      const r=get(id(),"photobook");
      mine(r);
      if (kind==="bookdelete") run("DELETE FROM together_log WHERE space_id=? AND id=?",space,r.id);
      else update(r,{title:title(),note:optional(b.note)});
      break;
    }
    case "bookadd":
    case "booktake":
    case "bookcover": {
      const r=get(id(),"photobook");
      if (kind==="bookcover") {
        const cover=sharedPhoto(b.photo);
        requireValue(r.photos.includes(cover),"请先把这张照片加入相册。",409);
        update(r,{cover});
      } else {
        // Read the latest membership inside the write transaction so simultaneous edits compose.
        const ids=new Set(selectedPhotos(b.photos));
        const photos=kind==="bookadd"?[...new Set([...ids,...r.photos])]:r.photos.filter(id=>!ids.has(id));
        update(r,{photos,cover:photos.includes(r.cover)?r.cover:photos[0]||""});
      }
      break;
    }
    case "photocomment":
      put(kind,{photo:sharedPhoto(b.photo),content:text(b.content,240)});
      break;
    case "deletecomment": {
      const r=get(id(),"photocomment");
      mine(r);
      run("DELETE FROM together_log WHERE space_id=? AND id=?",space,r.id);
      break;
    }
    case "coupon": {
      const expires=b.expires===undefined||b.expires===""?"":date(b.expires);
      requireValue(!expires||expires>=day,"有效期不能早于今天。");
      const color=choice(b.color??"berry",Object.keys(catalog.couponColors));
      const motif=choice(b.motif??"heart",Object.keys(catalog.couponIcons));
      put(kind,{title:title(),note:optional(b.note),status:"issued",expires,color,motif});
      break;
    }
    case "redeem": {
      const r=get(id(),"coupon");
      requireValue(r.status==="issued" && r.author!==me,"只有收券人可以申请兑换未使用的券。",409);
      requireValue(!expiredCoupon(r,day),"这张券已过期，不能再申请兑换。",409);
      update(r,{status:"pending",requestedAt:now});
      break;
    }
    case "honor": {
      const r=get(id(),"coupon");
      mine(r);
      requireValue(r.status==="pending","请先由收券人申请。",409);
      update(r,{status:"used",usedAt:now});
      break;
    }
    case "event": {
      const old=b.id?get(id(),kind):null;
      if (old) {
        mine(old);
        requireValue(b.rev===(old.rev||0),"纪念日已变更，请刷新后再修改。",409);
      }
      requireValue(typeof b.annual==="boolean","请选择重复方式。");
      const fields={title:title(),day:date(b.day),annual:b.annual,lead:integer(b.lead,-1,90),rev:(old?.rev||0)+1};
      if (old) update(old,fields);
      else put(kind,fields);
      break;
    }
    case "meet": {
      const slot=()=>{
        const time=text(b.time,5);
        requireValue(/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time),"请填写有效的时间。");
        const target=date(b.day);
        const start=Date.parse(`${target}T${time}:00+08:00`);
        requireValue(start>now,"请选择将来的时间，按北京时间计算。");
        return {day:target,time,start,place:text(b.place,60),by:me};
      };
      if (b.action==="invite") {
        const wish=text(b.wish,48,true),name=text(b.title,100);
        if (wish) requireValue(one(`SELECT 1 FROM entries WHERE id=? AND kind='wishes' AND space_id=?
          AND completed=0 AND content=?`,wish,space,name),"心愿已变化，请重新选择。",409);
        const item=b.item===undefined?null:littleItem(b.item);
        if (item) {
          requireValue(!wish&&name===item.title,"请从原来的小事发起邀请。",409);
          requireValue(!one(`SELECT id FROM together_log WHERE space_id=? AND kind='meet'
            AND json_extract(body,'$.item')=? AND json_extract(body,'$.status') IN ('pending','accepted')`,
            space,item.key),"这件事已经有一张约会票了。",409);
        }
        const group=b.choiceId?get(text(b.choiceId,48),"datechoice"):null;
        if (group) {
          requireValue(group.status==="picked"&&group.rev===b.choiceRev,"共选已结束或已有约会票。",409);
          const source=catalog.ideas.find(q=>q.id===group.choice)||get(group.choice,"dateidea");
          requireValue(name===source.title&&!wish&&!item,"请使用选定的约会主题。");
        }
        const ticket=put(kind,{title:name,note:optional(b.note),wish,...(item&&{item:item.key}),offer:slot(),slot:null,status:"pending",rev:1});
        if (group) update(group,{status:"booked",ticket,rev:group.rev+1});
        break;
      }
      const row=get(id(),kind);
      const {status,offer,rev}=row;
      requireValue(b.rev===rev && ["pending","accepted"].includes(status),"约会票已更新，请刷新后再试。",409);
      const save=fields=>update(row,{...fields,lastActor:me,lastAction:b.action,rev:rev+1});
      if (b.action==="accept") {
        requireValue(offer&&offer.by!==me,"只有收到邀请的人可以确认。",403);
        requireValue(offer.start>now,"这个时间已过，请提议新时间。",409);
        save({status:"accepted",slot:offer,offer:null});
      } else if (b.action==="propose") {
        // Keep the agreed time on both calendars until the other person accepts the change.
        const next=slot();
        for (const existing of [offer,row.slot]) {
          requireValue(!existing||existing.start!==next.start||existing.place!==next.place,"请修改时间或地点。");
        }
        save({offer:next});
      } else if (b.action==="pass") {
        requireValue(offer,"没有待处理的邀请。",409);
        if (row.slot) save({offer:null});
        else save({status:offer.by===me?"cancelled":"declined"});
      } else if (b.action==="cancel") {
        requireValue(row.slot,"目前没有已确认的约会。",409);
        save({status:"cancelled",offer:null});
      } else if (b.action==="finish") {
        requireValue(row.slot&&row.slot.start<=now,"请在约定的时间到达后再完成。",409);
        if (b.completeWish===true) {
          const changed=run(`UPDATE entries SET completed=1 WHERE id=? AND space_id=? AND kind='wishes'
            AND content=? AND completed=0`,row.wish,space,row.title);
          requireValue(changed.changes,"心愿已变化，请刷新后重试。",409);
          run(`INSERT INTO plans VALUES(?,'日常','',?) ON CONFLICT(entry_id) DO UPDATE SET finished=excluded.finished`,row.wish,now);
          bumpWish(store,row.wish);
        }
        if (b.completeLittle===true) markLittle(littleItem(row.item),true);
        save({status:"done",offer:null,finished:now});
        task("date");
      } else fail(400,"请选择约会操作。");
      break;
    }
    case "couponmemo":
    case "meetnote": {
      const coupon=kind==="couponmemo";
      const ticket=get(id(),coupon?"coupon":"meet");
      requireValue(ticket.status===(coupon?"used":"done"),coupon?"兑现后才能写下回忆。":"完成约会后再写回忆。",409);
      const photo=text(b.photo,48,true);
      if (photo) requireValue(one(`SELECT 1 FROM entries WHERE id=? AND space_id=? AND kind='dailies' AND image<>''`,
        photo,space),"照片已不可用，请重新选择。");
      const tag=ticket.id+":"+me;
      const row=one("SELECT id,body FROM together_log WHERE space_id=? AND kind=? AND tag=?",space,kind,tag);
      const entry={ticket:ticket.id,photo,content:text(b.content,240)};
      if (row) update(row,entry);
      else put(kind,entry,tag);
      break;
    }
    case "plan": {
      const old=b.id?get(id(),kind):null;
      if (old) {
        mine(old);
        requireValue(b.rev===(old.rev||0),"日程刚有变化，请刷新后再修改。",409);
      }
      const repeat=choice(b.repeat??"none",calendarRules.periods);
      const first=date(b.day),until=b.until?date(b.until):"";
      requireValue(!until||repeat!=="none"&&until>=first,"结束日期不能早于重复日程的开始日期。");
      const time=text(b.time,5,true);
      requireValue(!time||/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time),"请填写有效的时间。");
      const fields={title:title(),day:first,time,note:optional(b.note),who:choice(b.who,["一起","个人"]),
        repeat,until,lead:integer(b.lead===undefined?1:b.lead,-1,90),rev:(old?.rev||0)+1,done:false,marks:{}};
      // Keep marks only on dates that still belong to the edited series.
      if (old) {
        const prior=old.done?{[old.day]:"done"}:old.marks||{};
        for (const [key,value] of Object.entries(prior)) {
          if (!calendarRules.matches(fields,key)) continue;
          if (repeat==="none") fields.done=value==="done";
          else fields.marks[key]=value;
        }
        update(old,fields);
      } else put(kind,fields);
      break;
    }
    case "planstate":
    case "finish": {
      const r=get(id(),"plan");
      if (r.who==="个人") mine(r);
      const recurring=r.repeat&&r.repeat!=="none";
      const legacy=kind==="finish"&&!recurring;
      requireValue(legacy&&b.rev===undefined||b.rev===(r.rev||0),"日程已更新，请刷新后再试。",409);
      const key=legacy&&b.day===undefined?r.day:date(b.day);
      requireValue(calendarRules.matches(r,key),"这一天不在该日程中。");
      const next=kind==="finish"?"done":choice(b.status,["done","skip","open"]);
      const before=calendarRules.status(r,key);
      if (next==="skip"||before==="skip") {
        mine(r);
        requireValue(recurring,"只能跳过重复日程中的一次。");
      }
      requireValue((before==="open")!==(next==="open"),"日程状态已变化。",409);
      const rev=(r.rev||0)+1;
      if (recurring) {
        const marks={...r.marks};
        if (next==="open") delete marks[key];
        else marks[key]=next;
        update(r,{marks,rev});
      } else update(r,{done:next==="done",rev});
      if (next==="done"&&r.who==="一起") task("date");
      break;
    }
    case "expense": {
      const old=b.id?get(id(),kind):null;
      if (old) {
        mine(old);
        requireValue(b.rev===(old.rev||0),"这笔账已更新，请刷新后再编辑。",409);
      }
      const amount=cents(b.amount),payer=choice(b.payer??"author",["author","partner"]);
      const split=choice(b.split??"none",["none","equal","custom"]);
      const otherShare=split==="custom"?cents(b.otherShare):split==="equal"?Math.floor(amount/2):0;
      requireValue(otherShare<=amount,"分摊金额不能超过整笔支出。");
      const tripId=text(b.tripId,48,true);
      if (tripId&&tripId!==old?.tripId) get(tripId,"trip");
      const fields={title:title(),day:date(b.day),category:choice(b.category,["饮食","交通","居家","娱乐","旅行","其他"]),
        amount,payer,split,otherShare,tripId,note:optional(b.note),rev:(old?.rev||0)+1,
        settled:!!old?.settled&&payer===old.payer&&amount===old.amount&&otherShare===old.otherShare};
      if (old) update(old,fields);
      else put(kind,fields);
      break;
    }
    case "settleexpense": {
      const row=get(id(),"expense");
      requireValue(row.otherShare>0&&typeof b.settled==="boolean","这笔支出没有可结算的分摊。");
      requireValue(row.rev===b.rev,"分摊已更新，请刷新后再确认。",409);
      update(row,{settled:b.settled,rev:row.rev+1});
      break;
    }
    case "budget": {
      const month=date(b.month+"-01").slice(0,7);
      const r=one("SELECT id,body FROM together_log WHERE space_id=? AND kind='budget' AND tag=?",space,month);
      const rev=r?(JSON.parse(r.body).rev||1):0;
      if (b.rev!==undefined) requireValue(b.rev===rev,"预算已更新，请刷新后再设置。",409);
      const values={month,amount:cents(b.amount),trip:b.trip?cents(b.trip):0,rev:rev+1};
      requireValue(values.trip<=values.amount,"旅行预算不能超过当月总预算。");
      if (r) update(r,values);
      else put(kind,values,month);
      break;
    }
    case "goal": {
      const old=b.id?get(id(),kind):null;
      if (old) {
        mine(old);
        requireValue(b.rev===(old.rev||0),"目标已更新，请刷新后再编辑。",409);
      }
      const fields={title:title(),amount:cents(b.amount),day:b.day?date(b.day):"",rev:(old?.rev||0)+1};
      if (old) update(old,fields);
      else put(kind,fields);
      break;
    }
    case "deposit":
      get(id(),"goal");
      put(kind,{goal:id(),amount:cents(b.amount),note:optional(b.note)});
      break;
    case "trip": {
      const old=b.id?get(id(),"trip"):null;
      if (old) {
        mine(old);
        requireValue((old.rev||0)===b.rev,"足迹已更新，请刷新后再编辑。",409);
      }
      let photos;
      if (b.photos!==undefined) {
        requireValue(Array.isArray(b.photos)&&b.photos.length<=12,"每一站最多可以选 12 张照片。");
        photos=selectedPhotos(b.photos,true);
        // Editing a caption while a photo is under review must not break restoration.
        const previous=old?.photos||(old?.photo?[old.photo]:[]);
        const removed=previous.filter(key=>!photos.includes(key));
        if (removed.length) {
          const hidden=new Set(store.all(
            "SELECT id FROM recycle WHERE space_id=? AND kind='dailies' AND id IN (SELECT value FROM json_each(?))",
            space,JSON.stringify(removed)).map(r=>r.id));
          requireValue(photos.length+hidden.size<=12,"部分照片正在回收站中，请减少选图数量后再保存。",409);
          previous.forEach((key,i)=>{if (hidden.has(key)) photos.splice(i,0,key);});
        }
      } else {
        const cover=text(b.photo,48,true);
        if (cover) requireValue(one("SELECT 1 FROM entries WHERE space_id=? AND kind='dailies' AND image<>'' AND id=?",space,cover),"请选择当前双人相册里的照片。");
        // A client with only a cover field must not discard the rest of the roll.
        photos=[...new Set([cover,...(old?.photos?.slice(1)||[])].filter(Boolean))];
      }
      // A custom marker belongs to this journal entry. Never use a temporary distance share.
      let pin=b.pin??"auto";
      if (Array.isArray(pin)) {
        requireValue(pin.length===2&&b.keepPoint===true,"请确认将手选的标记保存到旅行足迹。");
        pin=[integer(pin[0],-1800,1800),integer(pin[1],-900,900)];
      } else choice(pin,["auto","none"]);
      const fields={title:title(),day:dateValue(b.day),note:optional(b.note),photo:photos[0]||"",photos,pin,rev:(old?.rev||0)+1};
      requireValue(fields.day<=day,"请选择已经到访的日期。");
      if (b.wish) {
        requireValue(!old,"编辑足迹时不能同时完成心愿。");
        const wish=text(b.wish,48);
        const changed=run(`UPDATE entries SET completed=1 WHERE id=? AND space_id=? AND kind='wishes'
          AND completed=0 AND content=? AND id IN (SELECT entry_id FROM plans WHERE category='旅行')`,
          wish,space,text(b.wishTitle,100));
        requireValue(changed.changes,"旅行心愿已变化，请重新选择。",409);
        run("UPDATE plans SET finished=? WHERE entry_id=?",now,wish);
        bumpWish(store,wish);
        fields.wish=wish;
      }
      if (old) update(old,fields);
      else put(kind,fields);
      break;
    }
    case "song": {
      const key=put(kind,{...song,duration:uploaded?b.duration:0});
      if (uploaded) {
        checkSpace(store,space,unpack(uploaded).size);
        acceptMedia(store,uploaded);
        run("INSERT INTO track_files VALUES(?,?,?)",key,space,uploaded);
      }
      break;
    }
    case "listen":
      controlRoom(store,user,b);
      break;
    case "songlike": case "songnote": {
      const song=id();
      if (song!==catalog.themeSong.id&&!licensedSong(store,song)) get(song,"song");
      const tag=song+":"+me;
      const row=one("SELECT id,body FROM together_log WHERE space_id=? AND kind=? AND tag=?",space,kind,tag);
      if (kind==="songlike") requireValue(typeof b.liked==="boolean");
      const content=kind==="songnote"?text(b.content,240,true):"";
      if (kind==="songlike"?!b.liked:!content) {
        if (row) run("DELETE FROM together_log WHERE id=?",row.id);
      } else if (row) update(row,{content});
      else put(kind,{song,content},tag);
      break;
    }
    case "hundred": {
      markLittle(littleItem(String(integer(b.index,0,99))),b.checked,b.completion);
      break;
    }
    case "pairlink": {
      if (b.action==="remove") {
        const link=get(id(),kind);
        mine(link);
        run("DELETE FROM together_log WHERE space_id=? AND id=?",space,link.id);
        break;
      }
      requireValue(b.action==="add");
      const target=pairTarget(get(id()));
      requireValue(target,"请选择已完成的约会或小事。",409);
      const dateKey=date(b.day);
      const photos=store.all(`SELECT p.entry_id AS id FROM photo_tasks p JOIN entries e ON e.id=p.entry_id
        WHERE p.space_id=? AND p.day=? AND e.space_id=? AND e.kind='dailies' AND e.image<>'' ORDER BY p.entry_id`,
        space,dateKey,space).map(p=>p.id);
      requireValue(photos.length===2&&Array.isArray(b.photos)&&b.photos.length===2&&photos.every(id=>b.photos.includes(id)),
        "两张合拍照片已变化，请刷新后再试。",409);
      const tag=photos.join(":")+":"+target;
      if (!one("SELECT id FROM together_log WHERE space_id=? AND kind=? AND tag=?",space,kind,tag))
        put(kind,{day:dateKey,target,photos},tag);
      break;
    }
    case "littleidea": {
      const name=text(b.title,36);
      requireValue(one("SELECT COUNT(*) AS n FROM together_log WHERE space_id=? AND kind='littleidea'",space).n<100,
        "自定义小事最多 100 件。");
      put(kind,{title:name},name);
      break;
    }
    case "littledone": {
      const item=littleItem(b.item);
      requireValue(item.kind===kind);
      markLittle(item,b.checked,b.completion);
      break;
    }
    case "littlewant": {
      const {key}=littleItem(b.item),tag=key+":"+me;
      requireValue(typeof b.wanted==="boolean");
      if (!b.wanted) run("DELETE FROM together_log WHERE space_id=? AND kind=? AND tag=? AND author=?",space,kind,tag,me);
      else if (!one("SELECT id FROM together_log WHERE space_id=? AND kind=? AND tag=?",space,kind,tag))
        put(kind,{item:key},tag);
      break;
    }
    case "littlenote": {
      const item=littleItem(b.item),tag=item.key+":"+me;
      const done=one("SELECT id FROM together_log WHERE space_id=? AND kind=? AND tag=?",space,item.kind,item.key);
      requireValue(done&&done.id===b.completion,"完成记录已变化，请刷新后再写感想。",409);
      const photo=b.photo?sharedPhoto(b.photo):"",content=text(b.content,240,true);
      requireValue(content||photo,"写点感想或选一张照片。");
      revise(tag,{item:item.key,content,photo});
      break;
    }
    case "buy": {
      const item=choice(b.item,Object.keys(catalog.items)), cost=catalog.items[item][1];
      requireValue(!owns(item),"已经解锁。",409);
      requireValue(roomBalance(store,space).balance>=cost,"爱心不足，先一起完成今天的任务吧。",409);
      switchSeason(item);
      put("item",{item,cost,visible:true},item);
      break;
    }
    case "place": {
      const r=get(id(),"item");
      requireValue(typeof b.visible==="boolean");
      if (b.visible) switchSeason(r.item);
      update(r,{visible:b.visible});
      break;
    }
    case "petname": {
      requireValue(owns("cat"),"请先领养橘猫。");
      const name=text(b.name,10);
      run("DELETE FROM together_log WHERE space_id=? AND kind='petname'",space);
      put(kind,{name},"cat");
      break;
    }
    case "starlight": {
      requireValue(one("SELECT count(*) AS n FROM heart_log WHERE space_id=? AND task='water' AND day=?",space,day).n===2,
        "等你们今天都浇过水，再轻点天空试试。",409);
      put(kind,{day},"sky");
      break;
    }
    case "water": case "feed": case "brush": case "playcat": {
      if (kind!=="water") requireValue(owns("cat"),"请先领养橘猫。");
      requireValue(!one("SELECT 1 FROM heart_log WHERE space_id=? AND author=? AND day=? AND task=?",space,me,day,kind),"今天已经完成了。",409);
      task(kind);
      break;
    }
    case "remove": {
      const r=get(id());
      choice(r.kind,["plan","event","expense","goal","deposit","trip","song"]);
      mine(r);
      if (["plan","event","expense","goal"].includes(r.kind)&&b.rev!==undefined)
        requireValue(b.rev===(r.rev||0),"内容已更新，请重新确认。",409);
      if (r.kind==="goal") requireValue(!one(`SELECT 1 FROM together_log WHERE space_id=? AND kind='deposit'
        AND json_extract(body,'$.goal')=?`,space,r.id),"请先分别撤销存入记录。",409);
      require("./recycling").stashMoment(store,space,r.id);
      run("DELETE FROM together_log WHERE space_id=? AND id=?",space,r.id);
      break;
    }
    default: fail(404,"未知操作。");
  }
}

module.exports={togetherAction,togetherState,award,capturePhoto,integer,requireValue};
