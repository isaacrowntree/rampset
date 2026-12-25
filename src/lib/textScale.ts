/** The phone's text-size setting, as one CSS number: `--text-scale` on <html>,
 * 1 at the default. Every text size in the app multiplies by it (the text-*
 * utility in globals.css).
 *
 * iOS only tells the web through its system fonts: `-apple-system-body` is
 * 17px at the default, 14 at the smallest and 53 at the largest accessibility
 * size. macOS Safari knows that font too, at an unrelated 13px, so it's read
 * on iOS alone. Everywhere else the browser's own default font size (16px
 * unless changed) says the same thing.
 *
 * A string, because it runs inline in <head>: the size has to be right in the
 * first frame, before any bundle loads. It measures again whenever the app
 * comes back to the front, which is when the setting can have changed. */
export const TEXT_SCALE_SCRIPT = `(function(){
var root=document.documentElement;
var ios=!!(window.CSS&&CSS.supports&&CSS.supports("-webkit-touch-callout","none"));
function apply(){
try{
var probe=document.createElement("span");
probe.style.cssText="position:absolute;visibility:hidden;font:"+(ios?"-apple-system-body":"medium sans-serif");
root.appendChild(probe);
var scale=parseFloat(getComputedStyle(probe).fontSize)/(ios?17:16);
probe.remove();
if(!(scale>0))scale=1;
root.style.setProperty("--text-scale",String(Math.round(scale*1000)/1000));
if(scale<1)root.dataset.textSize="small";
else if(scale>1)root.dataset.textSize="large";
else delete root.dataset.textSize;
}catch(e){}
}
apply();
addEventListener("pageshow",apply);
document.addEventListener("visibilitychange",function(){if(!document.hidden)apply()});
})()`;
