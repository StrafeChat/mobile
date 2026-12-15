import fs from "node:fs";
const seed = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const look = {
  maya: ["online", "Running the game jam 🕹️"], leo: ["online", "Mixing a new track"], priya: ["online", "Drawing sunsets 🌅"],
  sam: ["idle", ""], jordan: ["dnd", "Heads down, shipping"], noor: ["online", ""],
};
for (const [u, [status, custom]] of Object.entries(look)) {
  const tok = seed.tokens[u];
  await fetch("http://localhost:4000/users/@me", { method: "PATCH", headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
    body: JSON.stringify({ presence: { status, custom_status: custom } }) }).then((r) => console.log(u, r.status));
  const open = () => {
    const ws = new WebSocket(`ws://localhost:4001/events?token=${tok}`);
    const t = setInterval(() => ws.readyState === 1 && ws.send(JSON.stringify({ op: 6 })), 15000);
    ws.onclose = () => { clearInterval(t); setTimeout(open, 2000); };
  };
  open();
}
