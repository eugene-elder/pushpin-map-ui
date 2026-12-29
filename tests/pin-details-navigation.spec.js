const { test, expect } = require("@playwright/test");
const { mockApi, unlock } = require("./helpers");

test.use({viewport:{width:390,height:844},hasTouch:true,isMobile:true});

const geometry={
  status:"tight",summary:"Wide entry, tight interior.",
  entrance_lat:30.99962,entrance_lon:-99.00055,
  route_segments:[{kind:"approach",severity:"green",direction:"westbound",highway:"I-24",distance_mi:1.23,label:"From I-24 Westbound",coords:[[30.99962,-99.00055],[31,-99]],note:"Take Exit 11 to the entrance."}]
};

async function boot(page) {
  await mockApi(page,null,null,{role:"admin"});
  await page.route("**/admin/pins/data-status**",route=>route.fulfill({
    status:200,contentType:"application/json",
    headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,content-type"},
    body:JSON.stringify({steps:[],turns:[]})
  }));
  await page.goto("about:blank");
  await unlock(page,{keepDrawerClosed:true});
  await page.evaluate(geometry=>{
    const p={...JSON.parse(JSON.stringify(DATA.pins[0])),number:1,place:"Navigation Test Park, Lebanon, TN",region:"TN",lat:31,lon:-99,is_rv_park:true,access_geometry:geometry};
    openPinDetails(p);
  },geometry);
  await expect(page.locator("#pinDetailsPanel")).toBeVisible();
  await expect(page.locator("#parkMapPanel")).toHaveCount(1);
  await page.waitForTimeout(400);
  await expect.poll(()=>depth(page)).toBe(1);
}
async function depth(page) {
  return page.evaluate(()=>history.state && history.state.hdtPinNav ? history.state.hdtPinNav.ids.length : 0);
}
async function positions(page) {
  return page.evaluate(()=>{
    const out={window:window.scrollY};
    document.querySelectorAll("#pinDetailsPanel, #pinDetailsBody, #pinDetailsBody .pin-details-cols, #pinDetailsBody .pin-details-left, #pinDetailsBody .pin-details-sat, #pinDetailsBody .pin-sec-body").forEach((n,i)=>{out[i]=n.scrollTop;});
    return out;
  });
}
async function scroll(page) {
  const before=await page.evaluate(async()=>{
    const body=document.getElementById("pinDetailsBody");
    const spacer=document.createElement("div");
    spacer.style.height="1600px";
    spacer.style.flex="none";
    body.append(spacer);
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const nodes=[document.getElementById("pinDetailsPanel"),body,...body.querySelectorAll(".pin-details-cols,.pin-details-left,.pin-details-sat")];
    let scrolled=false;
    for(const n of nodes) {
      const cs=getComputedStyle(n);
      if(n.scrollHeight>n.clientHeight+100 && /(auto|scroll)/.test(cs.overflowY)) {
        n.scrollTop=240;
        if(n.scrollTop>0){scrolled=true;break;}
      }
    }
    if(!scrolled) window.scrollTo(0,240);
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    return true;
  });
  const p=await positions(page);
  expect(Object.values(p).some(v=>v>0)).toBe(true);
  return p;
}
async function returned(page,before) {
  await expect(page.locator("#parkMapPanel")).not.toHaveClass(/park-map-fullscreen/);
  await expect(page.locator("#satLightbox")).toBeHidden();
  await expect(page.locator(".pin-nav-overlay")).toHaveCount(0);
  await expect(page.locator("#pinDetailsPanel")).toBeVisible();
  await expect(page.locator("#pinDetailsPanel .pin-details-title")).toHaveText("Navigation Test Park, Lebanon, TN");
  await expect.poll(()=>depth(page)).toBe(1);
  await page.waitForTimeout(100);
  expect(await positions(page)).toEqual(before);
}
async function expand(page,kind) {
  await page.evaluate(kind=>{
    if(kind==="map") enterParkMapFullscreen();
    if(kind==="photo") openSatLightbox("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'/%3E","Test photo");
    if(kind==="status") {
      let btn=document.querySelector("#pinDetailsPanel .pin-data-status-btn");
      if(!btn) {
        window.isSuperAdminUi=()=>true; const session=getSession();
        setSession({...session,role:"admin"});
        btn=pinDataStatusButton(detailsPin);
        const row=document.createElement("div");
        row.append(btn);
        document.getElementById("pinDetailsBody").prepend(row);
      }
      btn.click();
    }
    if(kind==="route") document.querySelector("#pinDetailsPanel .pin-route-detail-btn").click();
  },kind);
  await expect.poll(()=>depth(page)).toBe(2);
}
async function closeView(page,kind,method) {
  const selector=kind==="map" ? ["#parkMapExitFullscreen","#parkMapFullscreenClose"] :
    kind==="photo" ? ["#satLightboxBack","#satLightboxClose"] :
    [".pin-nav-overlay .pin-nav-back",".pin-nav-overlay .pin-nav-close"];
  for(const s of selector) {
    const b=page.locator(s);
    await expect(b).toBeVisible();
    const box=await b.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(48);
    expect(box.height).toBeGreaterThanOrEqual(48);
  }
  await expect(page.locator(selector[0])).toContainText("← Back");
  if(method==="history") await page.evaluate(()=>history.back());
  else await page.locator(selector[method==="back"?0:1]).click();
}

for(const method of ["back","close","history"]) {
  test("full-screen map returns to the same scrolled pin with "+method,async({page})=>{
    await boot(page);
    const before=await scroll(page);
    const length=await page.evaluate(()=>history.length);
    await expand(page,"map");
    await page.evaluate(()=>enterParkMapFullscreen());
    expect(await depth(page)).toBe(2);
    expect(await page.evaluate(()=>history.length)).toBe(length+1);
    await closeView(page,"map",method);
    await returned(page,before);

    await expand(page,"map");
    await page.evaluate(()=>fillPinDetails(detailsPin,{keepScroll:true}));
    await expect(page.locator("#parkMapPanel")).toHaveClass(/park-map-fullscreen/);
    expect(await depth(page)).toBe(2);
    await closeView(page,"map",method);
    await expect(page.locator("#parkMapPanel")).not.toHaveClass(/park-map-fullscreen/);
    await expect(page.locator("#pinDetailsPanel .pin-details-title")).toHaveText("Navigation Test Park, Lebanon, TN");
    await expect.poll(()=>depth(page)).toBe(1);

    await page.evaluate(()=>history.back());
    await expect(page.locator("#pinDetailsPanel")).toBeHidden();
    await expect.poll(()=>depth(page)).toBe(0);
    await Promise.all([
      page.waitForURL("about:blank"),
      page.evaluate(()=>{setTimeout(()=>history.back(),0);})
    ]);
  });
}

test("photos, data status and route details return to the same pin",async({page})=>{
  await boot(page);
  const before=await scroll(page);
  for(const kind of ["photo","status","route"]) {
    for(const method of ["back","close","history"]) {
      await expand(page,kind);
      if(kind==="status") await expect(page.locator(".pin-nav-overlay .pin-data-status")).toContainText("Verified by:");
      await closeView(page,kind,method);
      await returned(page,before);
    }
  }
  await page.locator("#pinDetailsClose").click();
  await expect(page.locator("#pinDetailsPanel")).toBeHidden();
  await expect.poll(()=>depth(page)).toBe(0);
});
