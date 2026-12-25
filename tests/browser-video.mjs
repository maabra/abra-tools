import {promises as fs} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {launchBrowser,makeVideo,openTool} from './helpers.mjs';

// Needs a running server. WebM is used because every test browser can preview it.
const BASE=process.env.BASE_URL||'http://localhost:3000';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'abra-video-'));
const fixture=path.join(dir,'source.webm');
await makeVideo(fixture,{size:'160x120',rate:12,seconds:2.5,codec:'libvpx'});
try {
  // A browser for each screen size, side by side.
  await Promise.all([1440,390].map(async width=>{
    const browser=await launchBrowser();
    try {
    const page=await browser.newPage({viewport:{width,height:900}}),errors=[],submissions=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',req=>{if(req.method()==='POST'&&new URL(req.url()).pathname==='/api/jobs')submissions.push(req.postDataBuffer()?.toString()||'');});
    await page.goto(BASE);
    await openTool(page,'Actually a GIF');
    await page.locator('input[type=file]').first().setInputFiles(fixture);
    await page.getByText('Source detected',{exact:true}).waitFor({timeout:20000});
    assert.equal(await page.getByLabel('Duration (seconds)',{exact:true}).inputValue(),'2.5');
    assert.equal(await page.getByLabel('Width (pixels)',{exact:true}).inputValue(),'160');
    assert.equal(await page.getByLabel('Frames per second',{exact:true}).inputValue(),'12');
    assert.match(await page.locator('.video-source').innerText(),/160 × 120 px/);
    await page.waitForFunction(()=>document.querySelector('.source-player')?.videoWidth===160);
    await page.getByRole('slider',{name:'Clip start'}).fill('1');
    assert.equal(await page.getByLabel('Duration (seconds)',{exact:true}).inputValue(),'1.5');
    await page.getByRole('slider',{name:'Clip end'}).fill('2');
    assert.equal(await page.getByLabel('Duration (seconds)',{exact:true}).inputValue(),'1');
    await page.getByLabel('Duration (seconds)',{exact:true}).fill('1');
    await page.getByLabel('Width (pixels)',{exact:true}).fill('80');
    await page.getByLabel('Frames per second',{exact:true}).fill('8');
    await page.getByRole('button',{name:'Make it a GIF'}).click();
    await page.locator('.results').waitFor({timeout:30000});
    const downloading=page.waitForEvent('download');await page.locator('.result-row a').click();
    const downloaded=await downloading;const meta=await sharp(await fs.readFile(await downloaded.path()),{animated:true}).metadata();
    assert.equal(meta.width,80);assert.equal(meta.pageHeight,60);assert.equal(meta.pages,8);
    assert.equal(submissions.length,2);assert.match(submissions[1],/sourceId/);assert.doesNotMatch(submissions[1],/filename=/);
    await page.getByRole('button',{name:'Reset to source'}).click();
    assert.equal(await page.getByLabel('Duration (seconds)',{exact:true}).inputValue(),'2.5');
    assert.equal(await page.getByLabel('Width (pixels)',{exact:true}).inputValue(),'160');
    await page.waitForFunction(()=>document.querySelector('.result-preview')===null||document.querySelector('.result-preview').naturalWidth===80);
    // Exercise the pasted-link UI without depending on X availability or network access.
    await page.getByRole('button',{name:'Clear all'}).click();
    await page.route('**/api/jobs',route=>route.fulfill({json:{id:'mock-linked-source'}}));
    await page.route('**/api/jobs/mock-linked-source',route=>route.fulfill({json:{id:'mock-linked-source',status:'done',progress:100,metadata:{duration:70,width:1920,height:1080,fps:59.94},results:[],warnings:[]}}));
    await page.locator('#post-link').fill('https://x.com/example/status/123');
    await page.getByText('Source detected',{exact:true}).waitFor({timeout:10000});
    assert.equal(await page.getByLabel('Duration (seconds)',{exact:true}).inputValue(),'60');
    assert.equal(await page.getByLabel('Width (pixels)',{exact:true}).inputValue(),'1280');
    assert.equal(await page.getByLabel('Frames per second',{exact:true}).inputValue(),'30');
    assert.match(await page.locator('.video-source').innerText(),/1920 × 1080 px/);
    assert.match(await page.locator('.video-source').innerText(),/59.94 fps/);
    await page.locator('#post-link').fill('https://127.0.0.1/private');
    await page.locator('.video-source .alert').waitFor();
    assert.equal(await page.getByText('Source detected',{exact:true}).count(),0);
    assert.equal(await page.getByLabel('Width (pixels)',{exact:true}).inputValue(),'');
    await page.unroute('**/api/jobs');
    await openTool(page,'Video squeeze');
    await page.locator('input[type=file]').first().setInputFiles(fixture);
    await page.getByText('Source detected',{exact:true}).waitFor();
    await page.getByRole('slider',{name:'Clip end'}).fill('1');
    await page.getByRole('button',{name:'Squeeze my video'}).click();
    await page.locator('.results').waitFor();
    assert.match(await page.locator('.result-row').innerText(),/160 × 120 · 1\.\d s/);
    // An expired source is uploaded again without asking.
    let checks=0;
    await page.route(/\/api\/jobs\/[^/]+$/,route=>route.request().method()==='GET'&&!checks++?route.fulfill({status:404,json:{error:'expired'}}):route.continue());
    await page.getByRole('button',{name:'Squeeze my video'}).click();
    await page.locator('.result-row',{hasText:'source-smaller.mp4'}).waitFor();
    assert.match(submissions.at(-1),/filename="source.webm"/);
    // A server that restarts loses its jobs. The page must say so instead of retrying forever.
    await page.route(/\/api\/jobs\/[^/]+$/,route=>route.fulfill({status:404,json:{error:'expired'}}));
    await page.getByRole('button',{name:'Squeeze my video'}).click();
    await page.getByText('The processing server restarted').waitFor({timeout:10000});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
    console.log(`PASS ${width}px: real metadata, single upload, GIF overrides, trimming, source reset, mocked link, invalid URL, video squeeze and lost jobs`);
    } finally {await browser.close();}
  }));
}finally{await fs.rm(dir,{recursive:true,force:true});}
