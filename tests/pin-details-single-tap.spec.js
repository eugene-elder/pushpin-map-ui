const { test, expect } = require("@playwright/test");
const { mockApi, unlock, revealMapPin, unclusterMapPins } = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-24T00:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Fullscreen Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        access_geometry: {
          status: "tight",
          summary: "Wide entry, tight interior.",
          entrance_lat: 30.99962,
          entrance_lon: -99.00055,
          route_segments: [
            { kind: "approach", severity: "green", direction: "westbound", highway: "I-24", distance_mi: 1.23, label: "From I-24 Westbound (Exit 11)", coords: [[30.99962, -99.00055], [30.9999, -99.0002], [31.0, -99.0]], note: "Take Exit 11 to the entrance." },
            { kind: "approach", severity: "amber", direction: "eastbound", highway: "I-24", distance_mi: 1.04, label: "From I-24 Eastbound (Exit 11)", coords: [[31.0004, -98.9994], [31.0002, -98.9997], [31.0, -99.0]], note: "Eastbound exit to the entrance." },
          ],
          pads: [
            { type: "pull_through", length_ft: 72, coords: [[31.00005, -99.00012], [31.00005, -98.99988], [30.99985, -98.99988], [30.99985, -99.00012]] },
          ],
        },
        bridges: {
          status: "flagged",
          items: [{
            lat: 31.048,
            lon: -99.042,
            severity: "caution",
            direction: "South",
            distance_mi: 1.42,
            road_name: "AXTELL ANCENY RD",
            reason: "weight-posted (26t operating)",
            clearance_in: 1188.2,
            operating_tons: 26.0,
            nbi_structure_id: "MT:L16494000+05001",
          }],
        },
      },
      {
        number: 2,
        place: "Nearby Sister Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.08,
        lon: -99.05,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
};


for (const view of [
  { name:"landscape tablet", viewport:{width:1024,height:768} },
  { name:"portrait tablet", viewport:{width:768,height:1024} },
]) {
  test.describe(view.name, () => {
    test.use({ viewport:view.viewport, hasTouch:true, isMobile:true });

    async function open(page) {
      await mockApi(page, DATA);
      await unlock(page, {keepDrawerClosed:true});
      await unclusterMapPins(page);
      await page.evaluate(() => mainLeaflet.setView([31, -99], 12, {animate:false}));
      await revealMapPin(page, "m1");
      await page.locator('#mainLeaflet .mpin[data-key="m1"]').tap();
      await expect(page.locator("#pinDetailsPanel")).toBeVisible();
      await expect(page.locator("#pinDetailsPanel")).toContainText("Fullscreen Park");
      await page.locator("#parkLeaflet").scrollIntoViewIfNeeded();
      await expect(page.locator("#parkLeaflet")).toBeVisible();
      await page.waitForTimeout(250);
    }

    async function gesture(page, selector, points) {
      const box=await page.locator(selector).boundingBox();
      const cdp=await page.context().newCDPSession(page);
      const x=box.x+box.width/2, y=box.y+Math.min(box.height/2,box.height-35);
      if(points==="pinch") {
        await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:x-25,y,id:0},{x:x+25,y,id:1}]});
        for(let i=1;i<=5;i++) {
          await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x-25-i*10,y,id:0},{x:x+25+i*10,y,id:1}]});
          await page.waitForTimeout(30);
        }
      } else {
        await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:x-50,y,id:0}]});
        for(let i=1;i<=6;i++) {
          await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x-50+i*16,y,id:0}]});
          await page.waitForTimeout(30);
        }
      }
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      await cdp.detach();
      await page.waitForTimeout(450);
    }

    test("one tap opens details and one more tap on the park map opens full screen", async ({page}) => {
      await open(page);
      const park=page.locator("#parkMapPanel");

      const before=await page.evaluate(()=>parkLeaflet.getCenter());
      await gesture(page,"#parkLeaflet","pan");
      await expect(park).not.toHaveClass(/park-map-fullscreen/);
      const after=await page.evaluate(()=>parkLeaflet.getCenter());
      expect(Math.abs(after.lng-before.lng)+Math.abs(after.lat-before.lat)).toBeGreaterThan(0);

      const zoom=await page.evaluate(()=>parkLeaflet.getZoom());
      await gesture(page,"#parkLeaflet","pinch");
      await expect(park).not.toHaveClass(/park-map-fullscreen/);
      await expect.poll(()=>page.evaluate(()=>parkLeaflet.getZoom())).toBeGreaterThan(zoom);

      const oldZoom=await page.evaluate(()=>parkLeaflet.getZoom());
      await page.locator("#parkLeaflet .leaflet-control-zoom-out").tap();
      await expect.poll(()=>page.evaluate(()=>parkLeaflet.getZoom())).toBeLessThan(oldZoom);
      await expect(park).not.toHaveClass(/park-map-fullscreen/);

      await page.locator("#parkLeaflet").tap();
      await expect(park).toHaveClass(/park-map-fullscreen/);
      await expect(page.locator("#parkMapExitFullscreen")).toBeVisible();

      await page.waitForTimeout(700);
      const fullZoom=await page.evaluate(()=>parkLeaflet.getZoom());
      await page.locator("#parkLeaflet .leaflet-control-zoom-in").tap();
      await expect.poll(()=>page.evaluate(()=>parkLeaflet.getZoom())).toBeGreaterThan(fullZoom);
      await expect(park).toHaveClass(/park-map-fullscreen/);

      await page.locator("#parkMapExitFullscreen").tap();
      await expect(park).not.toHaveClass(/park-map-fullscreen/);
      await expect(page.locator("#pinDetailsPanel")).toBeVisible();
      await page.waitForTimeout(750);
      await page.locator("#parkLeaflet").tap();
      await expect(park).toHaveClass(/park-map-fullscreen/);
    });

    test("one tap on a mini-map route line opens full screen without a tooltip", async ({page}) => {
      await open(page);
      const routePoint=async()=>page.evaluate(()=>{
        applyDetailsSatTab("snapshot");
        parkLeaflet.setZoom(parkLeaflet.getZoom(),{animate:false});
        const box=document.getElementById("parkLeaflet").getBoundingClientRect();
        for(const path of document.querySelectorAll("#parkLeaflet path.approach-route, #parkLeaflet path.approach-route-line, #parkLeaflet path.approach-route-hit")) {
          const len=path.getTotalLength();
          for(const f of [0.35,0.5,0.65,0.2,0.8]) {
            const pt=path.getPointAtLength(len*f).matrixTransform(path.getScreenCTM());
            if(pt.x>box.left+8 && pt.x<box.right-8 && pt.y>box.top+8 && pt.y<box.bottom-8) {
              const hit=document.elementFromPoint(pt.x,pt.y);
              if(hit && hit.closest("#parkLeaflet") && !hit.closest(".leaflet-control")) return {x:pt.x,y:pt.y};
            }
          }
        }
        // Use the same route coordinates if the SVG class has a different name.
        let result=null;
        parkOverlayGroup.eachLayer(layer=>{
          if(result || layer._approachRouteIndex==null || !layer.getLatLngs) return;
          const ll=layer.getLatLngs();
          if(ll.length<2) return;
          const a=parkLeaflet.latLngToContainerPoint(ll[0]), b=parkLeaflet.latLngToContainerPoint(ll[ll.length-1]);
          result={x:box.x+(a.x+b.x)/2,y:box.y+(a.y+b.y)/2};
        });
        return result;
      });
      const overlays=async()=>page.evaluate(()=>{
        const result={count:0,interactive:0,tooltips:0,popups:0,titles:0};
        for(const group of [parkOverlayGroup,parkBridgeGroup]) group.eachLayer(layer=>{
          result.count++;
          if(layer.options.interactive!==false) result.interactive++;
          if(layer.getTooltip && layer.getTooltip()) result.tooltips++;
          if(layer.getPopup && layer.getPopup()) result.popups++;
          if(layer.options.title) result.titles++;
        });
        return result;
      });
      const mini=await overlays();
      expect(mini.count).toBeGreaterThan(0);
      expect({interactive:mini.interactive,tooltips:mini.tooltips,popups:mini.popups,titles:mini.titles})
        .toEqual({interactive:0,tooltips:0,popups:0,titles:0});

      let point=await routePoint();
      expect(point).not.toBeNull();
      await page.mouse.move(point.x,point.y);
      await page.waitForTimeout(150);
      await expect(page.locator("#parkLeaflet .leaflet-tooltip, #parkLeaflet .leaflet-popup")).toHaveCount(0);

      await page.evaluate(()=>{
        window.__tooltipSeen=false;
        window.__tooltipObserver=new MutationObserver(()=>{
          if(!parkMapFullscreen && document.querySelector("#parkLeaflet .leaflet-tooltip, #parkLeaflet .leaflet-popup")) window.__tooltipSeen=true;
        });
        window.__tooltipObserver.observe(document.getElementById("parkLeaflet"),{childList:true,subtree:true});
      });
      await page.touchscreen.tap(point.x,point.y);
      await expect(page.locator("#parkMapPanel")).toHaveClass(/park-map-fullscreen/);
      expect(await page.evaluate(()=>window.__tooltipSeen)).toBe(false);
      await expect(page.locator("#parkLeaflet .leaflet-tooltip, #parkLeaflet .leaflet-popup")).toHaveCount(0);

      await page.waitForTimeout(750);
      expect((await overlays()).tooltips).toBeGreaterThan(0);
      point=await routePoint();
      await page.mouse.move(point.x,point.y);
      await expect(page.locator("#parkLeaflet .leaflet-tooltip")).toBeVisible();

      await page.locator("#parkMapExitFullscreen").tap();
      await expect(page.locator("#parkMapPanel")).not.toHaveClass(/park-map-fullscreen/);
      const exited=await overlays();
      expect(exited.interactive).toBe(0);
      expect(exited.tooltips).toBe(0);
      expect(exited.popups).toBe(0);
      await expect(page.locator("#parkLeaflet .leaflet-tooltip, #parkLeaflet .leaflet-popup")).toHaveCount(0);
    });

    test("one tap on the approach satellite image opens the interactive full-screen map", async ({page}) => {
      await open(page);
      await page.evaluate(()=>{
        const thumb=accessGeometryCard(detailsPin).querySelector(".sat-snap");
        document.getElementById("pinDetailsBody").append(thumb);
        thumb.id="test-approach-thumbnail";
      });
      const thumb=page.locator("#test-approach-thumbnail .sat-snap-btn");
      await expect(thumb).toBeEnabled();
      await thumb.scrollIntoViewIfNeeded();
      await thumb.tap();
      await expect(page.locator("#parkMapPanel")).toHaveClass(/park-map-fullscreen/);
      await expect(page.locator("#satLightbox")).toBeHidden();
    });
  });
}
