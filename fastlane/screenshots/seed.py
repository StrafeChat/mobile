import json, urllib.request, time, uuid, sys
API="http://localhost:4000"; S=sys.argv[1]; PW="demo-store-shots-2026"
def call(method, path, tok=None, body=None, ok404=False):
    h={"Content-Type":"application/json"}
    if tok: h["Authorization"]="Bearer "+tok
    req=urllib.request.Request(API+path, data=json.dumps(body).encode() if body is not None else None, headers=h, method=method)
    for attempt in range(20):
        try:
            r=urllib.request.urlopen(req); t=r.read(); return json.loads(t) if t else {}
        except urllib.error.HTTPError as e:
            if e.code==429: time.sleep(15); continue
            raise SystemExit(f"{method} {path} -> {e.code} {e.read().decode()[:300]}")
def upload(path, tok, file, fields=None):
    b=uuid.uuid4().hex; data=b""
    for k,v in (fields or {}).items():
        data+=f"--{b}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode()
    data+=f"--{b}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{file.split('/')[-1]}\"\r\nContent-Type: image/png\r\n\r\n".encode()+open(file,"rb").read()+f"\r\n--{b}--\r\n".encode()
    req=urllib.request.Request(API+path,data=data,method="POST",headers={"Authorization":"Bearer "+tok,"Content-Type":"multipart/form-data; boundary="+b})
    try: return json.loads(urllib.request.urlopen(req).read() or b"{}")
    except urllib.error.HTTPError as e: raise SystemExit(f"upload {path} -> {e.code} {e.read().decode()[:300]}")
people=[("alex","Alex"),("maya","Maya"),("leo","Leo"),("priya","Priya"),("sam","Sam"),("jordan","Jordan"),("noor","Noor")]
T={}; U={}
for u,name in people:
    email=f"demo-{u}@example.com"
    try:
        r=call("POST","/auth/login",body={"email":email,"password":PW})
    except SystemExit:
        call("POST","/auth/register",body={"email":email,"username":f"{u}","password":PW,"date_of_birth":"1998-05-04T00:00:00Z"})
        r=call("POST","/auth/login",body={"email":email,"password":PW})
    T[u]=r.get("token") or r.get("access_token")
    me=call("GET","/users/@me",T[u]); U[u]=me["id"]
    call("PATCH","/users/@me",T[u],{"display_name":name})
print("users",U)
def space(owner,name,icon):
    sp=call("POST","/spaces",T[owner],{"name":name}); sid=sp["id"]
    upload(f"/spaces/{sid}/icon",T[owner],f"{S}/assets/{icon}.png")
    return sid
def room(owner,sid,name,typ=3,parent=None,topic=None):
    b={"name":name,"type":typ}
    if parent: b["parent_id"]=parent
    if topic: b["topic"]=topic
    return call("POST",f"/spaces/{sid}/rooms",T[owner],b)["id"]
def join(owner,sid,who):
    inv=call("POST",f"/spaces/{sid}/invites",T[owner],{})
    for w in who: call("POST",f"/spaces/invites/{inv['code']}/join",T[w],{})
def say(u,rid,text,**kw):
    b={"plaintext":text}; b.update(kw); m=call("POST",f"/rooms/{rid}/messages",T[u],b); time.sleep(0.35); return m["id"]
def react(rid,mid,emoji,who):
    for w in who: call("PUT",f"/rooms/{rid}/messages/{mid}/reactions/{urllib.parse.quote(emoji)}",T[w])
import urllib.parse
# --- Pixel Forge
pf=space("maya","Pixel Forge","pixel-forge")
rooms=call("GET",f"/spaces/{pf}/rooms",T["maya"])
default=[r for r in rooms if r.get("type")==3]
info=room("maya",pf,"Info",5); comm=room("maya",pf,"Community",5); voice=room("maya",pf,"Voice",5)
welcome=room("maya",pf,"welcome",3,info); ann=room("maya",pf,"announcements",3,info)
general=default[0]["id"] if default else room("maya",pf,"general",3)
call("POST",f"/spaces/{pf}/rooms/move",T["maya"],{"channel_id":general,"parent_section_id":comm})
showcase=room("maya",pf,"showcase",3,comm); help_=room("maya",pf,"help",3,comm); off=room("maya",pf,"off-topic",3,comm)
lounge=room("maya",pf,"Lounge",4,voice); stream=room("maya",pf,"Dev Stream",4,voice)
join("maya",pf,["alex","leo","priya","sam","jordan","noor"])
mod=call("POST",f"/spaces/{pf}/roles",T["maya"],{"name":"Moderator","color":0x34d399,"hoist":True})["id"]
art=call("POST",f"/spaces/{pf}/roles",T["maya"],{"name":"Artist","color":0xf472b6,"hoist":True})["id"]
dev=call("POST",f"/spaces/{pf}/roles",T["maya"],{"name":"Developer","color":0x60a5fa,"hoist":True})["id"]
for u,r in [("maya",mod),("sam",mod),("priya",art),("noor",art),("leo",dev),("jordan",dev),("alex",dev)]:
    call("PUT",f"/spaces/{pf}/members/{U[u]}/roles/{r}",T["maya"])
say("maya",welcome,"Welcome to Pixel Forge! 🕹️ Share what you're building, ask for help, and join the Friday playtests.")
m=say("maya",general,"Morning all ☀️ The game jam theme drops at noon. Who's in?")
react(general,m,"🙋",["leo","priya","jordan","noor"])
say("jordan",general,f"In! Teaming up with <@{U['noor']}> again",mentions=[U["noor"]])
att=upload(f"/rooms/{general}/attachments",T["priya"],f"{S}/assets/showcase.png",{"width":1200,"height":675})
img=say("priya",general,"Finished the sunset level last night. Feedback welcome 🌅",attachments=[att["id"]])
react(general,img,"🔥",["maya","leo","sam","jordan","alex"]); react(general,img,"😍",["noor","leo","maya"]); react(general,img,"👏",["sam","alex"])
say("leo",general,"The parallax on those hills is so good. How many layers?",reply_to_id=img)
say("priya",general,"Three, plus the water shimmer. Every pixel placed by hand 😅")
q=say("alex",general,"Playtest in the Lounge at 8 tonight? 🎮")
react(general,q,"👍",["maya","priya","sam","noor"])
say("maya",ann,"Game jam starts Saturday at noon! Theme reveal in this room 📣")
say("sam",help_,"Anyone know why my sprite sheet bleeds at 2x scale?")
say("noor",off,"Rain all day here. Perfect pixel-pushing weather 🌧️")
# --- other spaces for the rail
sw=space("leo","Synthwave Club","synthwave"); join("leo",sw,["alex","noor","sam"])
tr=space("jordan","Trail Runners","trail"); join("jordan",tr,["alex","priya"])
bk=space("noor","Book Nook","books"); join("noor",bk,["alex","maya"])
g=call("GET",f"/spaces/{sw}/rooms",T["leo"]); g=[r for r in g if r.get("type")==3][0]["id"]
say("leo",g,"New mix is up, 80 minutes of pure neon 🌆")
g=call("GET",f"/spaces/{tr}/rooms",T["jordan"]); g=[r for r in g if r.get("type")==3][0]["id"]
say("jordan",g,"Sunday 7am, ridge loop. Who's coming? 🏃")
# friends for alex
for u in ["maya","leo","priya","sam","jordan","noor"]:
    call("PUT",f"/users/@me/relationships/{U[u]}",T["alex"],{})
    call("PUT",f"/users/@me/relationships/{U['alex']}",T[u],{})
json.dump({"tokens":T,"ids":U,"spaces":{"pf":pf,"sw":sw,"tr":tr,"bk":bk},"rooms":{"general":general,"ann":ann,"lounge":lounge}},open(f"{S}/seed.json","w"))
print("done", pf, general)
