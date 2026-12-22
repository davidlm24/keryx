// Whether the church logo's file can be drawn here (useChurchLogo): `say`
// hears "" when it loads, its address when it does not, and it is looked for
// again every 30 s: the sync brings the church's profile before the file.
// -> stop(). Every output loads this: keep it tiny.
export function watchLogo(url, say, img = new Image()) {
    let timer;
    const look = () => { img.src = url; };
    img.onload = () => say("");
    img.onerror = () => { say(url); timer = setTimeout(look, 30_000); };
    look();
    return () => { clearTimeout(timer); img.onload = img.onerror = null; };
}
