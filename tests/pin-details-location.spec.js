const { test, expect } = require("@playwright/test");
const { mockApi, unlock } = require("./helpers");

const cases = [
  { type:"regular", patch:{number:238,place:"Nashville East / Lebanon KOA, Lebanon, TN",region:"Tennessee",address:"2100 Safari Camp Rd, Lebanon, TN 37087"}, title:"Nashville East / Lebanon KOA, Lebanon, TN", remaining:"" },
  { type:"Corps", patch:{id:"COE-232513",number:undefined,layer:"coe",name:"AMITY",lake_or_project:"West Point Lake",state:"AL"}, title:"AMITY", remaining:"West Point Lake · AL" },
  { type:"BTBT", patch:{number:1018,layer:"btbt",place:"Amarillo RV Resort, TX",region:"TX"}, title:"Amarillo RV Resort, TX", remaining:"" },
  { type:"personal", patch:{number:1001,id:"personal-test",is_personal:true,layer:"personal",place:"Circle RV Resort, El Cajon, CA",region:"CA",address:"100 Oak Lane"}, title:"Circle RV Resort, El Cajon, CA", remaining:"" },
];

async function boot(page) {
  await mockApi(page,null,null,{role:"admin"});
  await unlock(page,{keepDrawerClosed:true});
}
async function open(page,patch) {
  await page.evaluate(patch=>{
    const p={...JSON.parse(JSON.stringify(DATA.pins[0])),...patch};
    openPinDetails(p);
  },patch);
  await expect(page.locator("#pinDetailsPanel .pin-details-render-error")).toHaveCount(0);
}

for(const c of cases) {
  test(c.type+" pin details do not repeat the header name and place",async({page})=>{
    await boot(page);
    await open(page,c.patch);
    const panel=page.locator("#pinDetailsPanel");
    await expect(panel.locator(".pin-details-title")).toHaveText(c.title);
    if(c.remaining) await expect(panel.locator(".pin-details-loc")).toHaveText(c.remaining);
    else await expect(panel.locator(".pin-details-loc")).toHaveCount(0);

    if(c.type==="regular") {
      await open(page,{...c.patch,region:"Wilson County, Tennessee"});
      await expect(panel.locator(".pin-details-loc")).toHaveText("Wilson County");
    }
    if(c.type==="Corps") {
      await open(page,{...c.patch,name:"AMITY, West Point Lake, AL"});
      await expect(panel.locator(".pin-details-loc")).toHaveCount(0);
    }
    if(c.type==="personal") {
      await open(page,{...c.patch,place:"Sister's Driveway",region:"TX",tags:["family"]});
      await expect(panel.locator(".pin-details-loc")).toHaveText("TX");
      await expect(panel.locator(".ff-address")).toHaveText("100 Oak Lane");
    }
  });
}
