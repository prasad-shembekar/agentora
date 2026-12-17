const $ = id => document.getElementById(id);
let token = "", refresh = "", view = "market", agents = [], installed = new Set();
const status = message => { $("status").textContent = message; };
async function api(path, method = "GET", body, retry = true) {
  const response = await fetch("/api/v1" + path, { method, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...(body ? {"Content-Type":"application/json"} : {}) }, ...(body ? {body:JSON.stringify(body)} : {}) });
  if (response.status === 401 && refresh && retry && !path.startsWith("/auth/")) {
    const next = await api("/auth/refresh", "POST", {refreshToken:refresh}, false);
    token = next.accessToken; refresh = next.refreshToken;
    return api(path, method, body, false);
  }
  if (response.status === 204) return null;
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message || "Request failed");
  return result.data;
}
function el(tag, text) { const node = document.createElement(tag); node.textContent = text; return node; }
function button(text, action) { const node = el("button",text); node.type="button"; node.onclick=()=>run(action); return node; }
async function run(action) { try { await action(); } catch(error) { status(error.message); } }
async function render() {
  $("auth").hidden=!!token; $("logout").hidden=!token;
  agents=(await api("/catalog")).agents;
  installed=new Set(token ? (await api("/workspace/installations")).installations.map(x=>x.agentId) : []);
  const content=$("content"); content.replaceChildren();
  if(view==="settings"){
    if(!token){content.append(el("p","Sign in to configure your local model."));return;}
    const data=await api("/workspace/settings");
    const panel=el("article",""); panel.append(el("h2","Local model"));
    const label=el("label","Ollama model identifier"); const input=el("input",""); input.value=data.model; label.append(input); panel.append(label,button("Save model",async()=>{await api("/workspace/settings","PUT",{model:input.value});status("Model preference saved.");}));content.append(panel);return;
  }
  if(view==="installed"&&!token){content.append(el("p","Sign in to view your installed agents."));return;}
  const visible=agents.filter(a=>view!=="installed"||installed.has(a.id));
  if(!visible.length)content.append(el("p","No installed agents yet."));
  for(const agent of visible){
    const card=el("article","");card.append(el("small",agent.category+" · v"+agent.version),el("h2",agent.name),el("p",agent.description),el("p","Permissions: "+agent.permissions.join(", ")),el("small","Execution arrives in the next milestone."));
    const active=installed.has(agent.id);
    const action=button(active?"Uninstall":"Install to workspace",async()=>{if(!token){status("Sign in to install agents.");return;}await api("/workspace/installations/"+agent.id,active?"DELETE":"PUT");status(active?"Agent uninstalled.":"Agent installed.");await render();});
    card.append(el("p",""),action);content.append(card);
  }
}
for(const id of ["market","installed","settings"]) $(id).onclick=()=>run(async()=>{view=id;await render();});
$("login").onsubmit=e=>{e.preventDefault();run(async()=>{const data=await api("/auth/login","POST",Object.fromEntries(new FormData(e.target)));token=data.accessToken;refresh=data.refreshToken;e.target.reset();status("Signed in.");await render();});};
$("register").onsubmit=e=>{e.preventDefault();run(async()=>{await api("/auth/register","POST",Object.fromEntries(new FormData(e.target)));e.target.reset();status("Account created. Sign in to continue.");});};
$("logout").onclick=()=>run(async()=>{try{await api("/auth/logout","POST",{refreshToken:refresh});}finally{token="";refresh="";view="market";await render();status("Signed out.");}});
run(render);
