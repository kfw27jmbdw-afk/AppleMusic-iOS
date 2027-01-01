// Native AVFoundation AudioBridge (Debug toast ke saath)
function getNativeAudio() {
  return window.Capacitor?.Plugins?.AudioBridge || null;
}
 
function playWithNativeMix(url, crossfade = 4.0, startAt = 3.0) {
  const plugin = getNativeAudio();
  if (plugin) {
    if (typeof showTempMessage === 'function') showTempMessage(" Native AVFoundation Active");
    plugin.playMix({ url, crossfade, startAt });
    if (window.__amUnlockMiniPlayer) window.__amUnlockMiniPlayer();
    return true;
  }
  if (typeof showTempMessage === 'function') showTempMessage("⚠️ Fallback: Web Audio (No Bridge)");
  return false;
}


function pauseNativeAudio() {
  if (NativeAudio) NativeAudio.pause();
}

function resumeNativeAudio() {
  if (NativeAudio) NativeAudio.resume();
}

// ==========================================
// ==========================================
// ==========================================
// ==========================================
// 1. DYNAMIC CONFIGURATION (User Provided)
// ==========================================
// Pehle se saved keys uthao, agar nahi hain toh khali rakho
let API_KEY = localStorage.getItem('user_api_key') || '';
let CLIENT_ID = localStorage.getItem('user_client_id') || '';
const SCOPES = 'https://www.googleapis.com/auth/drive.readonly';
const DRIVE_FOLDER_ID = '1TA2Vsuk1vXbyaf1Vxn5CXBGViybHjY03'; // Tera target music folder

// Nature Engine Variables
let myLibrary = JSON.parse(localStorage.getItem('myLibrary')) || [];
let songNatureScores = JSON.parse(localStorage.getItem('songNatureScores')) || {};
const LASTFM_API_KEY = 'd15c4f64e9923f4d82b2fdf009dbc785'; // Yahan apni API key dalo


let tokenClient;
let accessToken = null;
let currentMenuIndex = null; // Sirf yahan rahega, 1811 se delete kar dena!

// --- SETTINGS MODAL FUNCTIONS ---

function openSettings() {
    const modal = document.getElementById('settings-modal');
    const apiKeyInput = document.getElementById('user-api-key');
    const clientIdInput = document.getElementById('user-client-id');

    if (modal && apiKeyInput && clientIdInput) {
        // Modal khulne par saved keys dikhao
        apiKeyInput.value = API_KEY;
        clientIdInput.value = CLIENT_ID;
        modal.style.display = 'block';
    }
}

function closeSettings() {
    const modal = document.getElementById('settings-modal');
    if (modal) modal.style.display = 'none';
}

function saveSettings() {
    const newKey = document.getElementById('user-api-key').value.trim();
    const newId = document.getElementById('user-client-id').value.trim();
    
    if (newKey && newId) {
        // LocalStorage mein permanent save karo
        localStorage.setItem('user_api_key', newKey);
        localStorage.setItem('user_client_id', newId);
        
        // Variables update karo
        API_KEY = newKey;
        CLIENT_ID = newId;
        
        closeSettings();
        showTempMessage(" Settings Saved & Applied");
        
        // Reload taaki Google Engine naye credentials ke saath start ho
        setTimeout(() => location.reload(), 1000);
    } else {
        alert("Bhai, dono fields bharna zaroori hai!");
    }
}





// ==========================================
// 2. GOOGLE API ENGINE (INIT & AUTH)
// ==========================================
// ==========================================
// 2. GOOGLE API ENGINE (INIT & AUTH)
// ==========================================

function gapiLoaded() {
    if (!API_KEY) return;

    // 🟢 Sabse bada badlav: 'client:picker' ke saath 'drive' bhi load karo
    gapi.load('client:picker', async () => {
        try {
            await gapi.client.init({
                apiKey: API_KEY,
                // DiscoveryDocs batata hai ki Drive API kaise use karni hai
                discoveryDocs: ['https://www.googleapis.com/discovery/v1/apis/drive/v3/rest'],
            });
            console.log(" Drive Client & Picker Ready");
        } catch (err) {
            console.error("GAPI Init Error:", err);
        }
    });
}





function gisLoaded() {
    // Agar CLIENT_ID nahi hai toh wait karo
    if (!CLIENT_ID) return;

    tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPES,
        callback: (resp) => {
            if (resp.error !== undefined) throw (resp);
            accessToken = resp.access_token;
            
            // Token save karlo session ke liye
            localStorage.setItem('drive_token', accessToken);
            
            //  NATURE ENGINE: Login hote hi background mein 1000 gaane sync karo
            syncDriveLibrary();
            
            // Login hote hi agar picker khulna tha toh khol do
            createPicker('file');
        },
    });

    const savedToken = localStorage.getItem('drive_token');
    if (savedToken) {
        accessToken = savedToken;
        //  NATURE ENGINE: Refresh par agar token hai, toh sync chala do
        syncDriveLibrary();
    }
}


function handleAuthClick() {
    // 🟢 Validation: Bina keys ke aage nahi badhne dena
    if (!API_KEY || !CLIENT_ID) {
        showTempMessage(" Please set API Key & Client ID first!");
        setTimeout(() => openSettings(), 800);
        return;
    }

    if (!tokenClient) {
        alert("Google services are initializing... Please try again.");
        return;
    }

    if (accessToken === null) {
        tokenClient.requestAccessToken({prompt: 'consent'});
    } else {
        createPicker('file'); // Seedha picker kholo
    }
}


//SYNC DRIVE LIBRARY
// 1. SILENT SYNC (1000 Songs)
async function syncDriveLibrary() {
    if (!accessToken) return;
    try {
        const res = await fetch(`https://www.googleapis.com/drive/v3/files?q='${DRIVE_FOLDER_ID}'+in+parents+and+trashed=false&fields=files(id,name,size)&pageSize=1000`, {
            headers: { 'Authorization': `Bearer ${accessToken}` }
        });
        const data = await res.json();
        myLibrary = data.files.map(f => ({ id: f.id, name: f.name.replace(/\.[^/.]+$/, ""), stamped: false }));
        localStorage.setItem('myLibrary', JSON.stringify(myLibrary));
        console.log(` Library Synced: ${myLibrary.length} songs hidden.`);
    } catch (e) { console.error("Sync Error", e); }
}

//  UPDATED NATURE ENGINE LOGIC (Keep this above Hybrid Search)
async function getNextNatureSong(currentTitle) {
    console.log(" AI is analyzing: " + currentTitle);

    // Agar API Key nahi hai toh seedha random logic par jao
    if (!LASTFM_API_KEY || LASTFM_API_KEY === 'YOUR_LASTFM_API_KEY') {
        return myLibrary[Math.floor(Math.random() * myLibrary.length)];
    }

    try {
        const res = await fetch(`https://ws.audioscrobbler.com/2.0/?method=track.getsimilar&track=${encodeURIComponent(currentTitle)}&api_key=${LASTFM_API_KEY}&format=json`);
        const data = await res.json();
        
        const sims = data.similartracks?.track || [];
        
        // Match logic: Mere 1000 hidden songs mein se dhoondo
        let match = myLibrary.find(s => 
            sims.some(sim => s.name.toLowerCase().includes(sim.name.toLowerCase()))
        );
        
        if (match) {
            console.log(" Nature Match Found: " + match.name);
            return match;
        }

        // Fallback: Agar internet par match nahi mila toh random hidden song
        return myLibrary[Math.floor(Math.random() * myLibrary.length)];
    } catch (e) { 
        console.error("Nature Engine Error:", e);
        return myLibrary[Math.floor(Math.random() * myLibrary.length)]; 
    }
}



/* ============================================================
    APPLE MUSIC ULTIMATE ENGINE (SYNC + SEARCH + PLAY)
   ============================================================ */

const CLOUD_ACC_NAME = "dh7lsxevl";
const VAULT_URL = "https://music-brain.v9kt5p79d4.workers.dev/vault";
window.cloudMusicCache = [];
let itunesMetaVault = JSON.parse(localStorage.getItem('itunes_meta_vault_v1') || '{}');
let vaultSyncTimer = null;

/* NONCLOUD CLEANUP (Vijay 2026-12-30): Cloudinary wale gaane rakho,
   baaki library se uda do. One-time migration neeche playlist/userLibrary
   load hone ke baad chalta hai; yahan sirf helpers hain taaki vault pull
   (load par) tombstoned gaane wapas na laaye. Explicit future add par
   tombstone clear ho jata hai, isliye naya JioSaavn add Recently Added
   me aaram se aayega. Search: NONCLOUD CLEANUP */
const AM_NONCLOUD_FLAG_KEY = 'am_noncloud_cleanup_v1';
const AM_NONCLOUD_BACKUP_KEY = 'am_noncloud_cleanup_backup_v1';
const AM_NONCLOUD_TOMBSTONE_KEY = 'am_noncloud_tombstones_v1';
function amIsCloudinarySong(song) {
    return !!(song && (song.isCloudinary || song.cloudId ||
        (song.url && /res\.cloudinary\.com/i.test(song.url))));
}
/* BLOCKED CLOUD SONG (Vijay 2026-12-30): Cloudinary wala
   'Jhalak Dikh La Ja Remix' permanently uda do — Cloudinary sync
   (music.json) use dobara kabhi na laaye. Ye block SIRF Cloudinary
   source par hai; JioSaavn ka same-name gaana add/Recently Added
   me bilkul chalega. Search: BLOCKED CLOUD SONG */
const AM_BLOCKED_CLOUD_KEY = 'am_blocked_cloud_songs_v1';
const AM_BLOCKED_CLOUD_BACKUP_KEY = 'am_blocked_cloud_song_backup_v1';
const AM_BLOCKED_CLOUD_NAMES = new Set(['jhalakdikhlajaremix']);
function amNormSongName(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}
function amLoadBlockedCloud() {
    const out = { names: new Set(AM_BLOCKED_CLOUD_NAMES), cloudIds: new Set(), urls: new Set() };
    const absorb = (rec) => {
        if (!rec || typeof rec !== 'object') return;
        (rec.names || []).forEach(n => { const v = amNormSongName(n); if (v) out.names.add(v); });
        (rec.cloudIds || []).forEach(id => { if (id) out.cloudIds.add(String(id)); });
        (rec.urls || []).forEach(u => { if (u) out.urls.add(String(u)); });
    };
    try { absorb(JSON.parse(localStorage.getItem(AM_BLOCKED_CLOUD_KEY) || 'null')); } catch (e) {}
    try {
        if (typeof userLibrary !== 'undefined' && userLibrary) absorb(userLibrary.blockedCloudSongs);
    } catch (e) {}
    return out;
}
function amSaveBlockedCloud(blocked) {
    const rec = { names: [...blocked.names], cloudIds: [...blocked.cloudIds], urls: [...blocked.urls] };
    try { localStorage.setItem(AM_BLOCKED_CLOUD_KEY, JSON.stringify(rec)); } catch (e) {}
    try {
        if (typeof userLibrary !== 'undefined' && userLibrary) userLibrary.blockedCloudSongs = rec;
    } catch (e) {}
    return rec;
}
function amIsBlockedCloudSong(song) {
    if (!song || typeof song !== 'object' || !amIsCloudinarySong(song)) return false;
    const blocked = amLoadBlockedCloud();
    return blocked.names.has(amNormSongName(song.name)) ||
        !!(song.cloudId && blocked.cloudIds.has(String(song.cloudId))) ||
        !!(song.url && blocked.urls.has(String(song.url)));
}
function amRecordBlockedCloudSong(song) {
    if (!song || !amIsCloudinarySong(song)) return false;
    const blocked = amLoadBlockedCloud();
    const before = blocked.cloudIds.size + blocked.urls.size;
    if (song.cloudId) blocked.cloudIds.add(String(song.cloudId));
    if (song.url) blocked.urls.add(String(song.url));
    const changed = (blocked.cloudIds.size + blocked.urls.size) !== before;
    amSaveBlockedCloud(blocked);
    return changed;
}
function amEntryIsBlockedCloud(entry) {
    if (entry == null || typeof entry === 'number') return false;
    if (typeof entry === 'object') {
        if (amIsBlockedCloudSong(entry)) return true;
        /* recentlyAdded/vault entry: key/url Cloudinary ho aur naam match */
        const keyUrl = String(entry.url || entry.key || '');
        return /res\.cloudinary\.com/i.test(keyUrl) &&
            amLoadBlockedCloud().names.has(amNormSongName(entry.name));
    }
    const s = String(entry);
    if (!/res\.cloudinary\.com/i.test(s)) return false;
    const blocked = amLoadBlockedCloud();
    if (blocked.urls.has(s)) return true;
    /* Cloudinary URL ke public_id slug me naam chhupa hota hai */
    const flat = amNormSongName(s);
    return [...blocked.names].some(n => n && flat.includes(n)) ||
        [...blocked.cloudIds].some(id => id && s.includes(id));
}
function amSongKeyOf(song) {
    if (!song) return null;
    if (song.driveId) return `drive:${song.driveId}`;
    if (song.localId) return `local:${song.localId}`;
    return song.url || song.name || null;
}
function amTombstoneKeysForSong(song) {
    const keys = new Set();
    if (!song || typeof song !== 'object') return keys;
    [amSongKeyOf(song), song.url,
     song.saavnId ? `saavn:${song.saavnId}` : null,
     song.driveId ? `drive:${song.driveId}` : null,
     song.localId ? `local:${song.localId}` : null
    ].forEach(k => { if (k) keys.add(String(k)); });
    return keys;
}
function amLoadTombstones(extra) {
    const tomb = new Set();
    try {
        (JSON.parse(localStorage.getItem(AM_NONCLOUD_TOMBSTONE_KEY) || '[]') || [])
            .forEach(k => { if (k) tomb.add(String(k)); });
    } catch (e) {}
    try {
        if (typeof userLibrary !== 'undefined' && Array.isArray(userLibrary.tombstones))
            userLibrary.tombstones.forEach(k => { if (k) tomb.add(String(k)); });
    } catch (e) {}
    (extra || []).forEach(k => { if (k) tomb.add(String(k)); });
    return tomb;
}
function amSaveTombstones(tomb) {
    const arr = [...tomb];
    try { localStorage.setItem(AM_NONCLOUD_TOMBSTONE_KEY, JSON.stringify(arr)); } catch (e) {}
    try {
        if (typeof userLibrary !== 'undefined' && userLibrary) userLibrary.tombstones = arr;
    } catch (e) {}
}
function amClearTombstoneForSong(song) {
    /* BLOCKED CLOUD SONG: explicit add bhi Cloudinary wale blocked
       gaane ko unblock nahi karega (JioSaavn wala alag hai, chalega) */
    if (amIsBlockedCloudSong(song)) return;
    const keys = amTombstoneKeysForSong(song);
    if (!keys.size) return;
    const tomb = amLoadTombstones();
    let changed = false;
    keys.forEach(k => { if (tomb.delete(k)) changed = true; });
    if (changed) amSaveTombstones(tomb);
}
function amEntryIsTombstoned(entry, tomb) {
    if (entry == null || typeof entry === 'number') return false;
    if (typeof entry === 'object') {
        return [entry.key, entry.url,
            entry.saavnId ? `saavn:${entry.saavnId}` : null,
            entry.driveId ? `drive:${entry.driveId}` : null,
            entry.localId ? `local:${entry.localId}` : null
        ].some(k => k && tomb.has(String(k)));
    }
    return tomb.has(String(entry));
}
function amEntryIsCloudinary(entry) {
    return typeof entry === 'string' && /res\.cloudinary\.com/i.test(entry);
}
/* Vault merge: tombstoned / purane (pre-cleanup) non-Cloudinary entries
   wapas nahi aayenge. Cloud library me cleanupDoneAt ho to wo post-cleanup
   hai — uske explicit future adds bharose se lo, sirf tombstone roko. */
function amMergeVaultLibrary(cloudLib, localLib) {
    cloudLib = cloudLib || {}; localLib = localLib || {};
    const tomb = amLoadTombstones(cloudLib.tombstones);
    let cleanupAt = 0;
    try { cleanupAt = (JSON.parse(localStorage.getItem(AM_NONCLOUD_FLAG_KEY) || 'null') || {}).doneAt || 0; } catch (e) {}
    const cloudPostCleanup = !!(cloudLib.cleanupDoneAt || (Array.isArray(cloudLib.tombstones) && cloudLib.tombstones.length));
    const _removedForRecent = { ...(cloudLib.removedEntries || {}), ...(localLib.removedEntries || {}) };
    const recentCloud = (Array.isArray(cloudLib.recentlyAdded) ? cloudLib.recentlyAdded : [])
        .filter(e => e && e.key && !_removedForRecent['recentlyAdded:' + e.key] &&
            !amEntryIsTombstoned(e, tomb) && !amEntryIsBlockedCloud(e) &&
            (cloudPostCleanup || (cleanupAt && (e.addedAt || 0) > cleanupAt)));
    const allowed = new Set();
    const allowList = (list) => (list || []).forEach(e => { if (typeof e === 'string') allowed.add(e); });
    allowList(localLib.songs); allowList(localLib.favourites);
    Object.values(localLib.playlists || {}).forEach(allowList);
    recentCloud.forEach(e => { allowed.add(e.key); if (e.url) allowed.add(e.url); });
    let dropped = 0;
    /* CLOUDFLARE LIBRARY SYNC: explicit removal tombstones — hataya hua
       gaana pull-merge me wapas nahi aayega (re-add par clear hota hai) */
    const removedEntries = { ...(cloudLib.removedEntries || {}), ...(localLib.removedEntries || {}) };
    const mergeList = (cloudList, localList, scope) => {
        const out = []; const seen = new Set();
        const localSet = new Set((localList || []).map(e => String(e)));
        const push = (e) => { const k = typeof e + ':' + e; if (!seen.has(k)) { seen.add(k); out.push(e); } };
        /* MANAGER SYNC FIX (2027-01-01): removal is device ke last
           sync se NAYA ho to local copy bhi hatao — warna manager/
           dusre device se hataya gaana merge me union hoke wapas
           aa jaata tha. Re-add par syncUpdatedAt removal se naya
           hota hai, isliye wapas add kiya gaana bacha rehta hai. */
        const removedAfterLocalSync = (e) => {
            const at = scope && removedEntries[scope + ':' + e];
            return !!at && (!localSet.has(String(e)) || at > (localLib.syncUpdatedAt || 0));
        };
        (cloudList || []).forEach(e => {
            if (typeof e === 'number') { if (cleanupAt) { dropped++; return; } push(e); return; }
            if (removedAfterLocalSync(e)) { dropped++; return; }
            if (amEntryIsTombstoned(e, tomb) || amEntryIsBlockedCloud(e)) { dropped++; return; }
            if (!cloudPostCleanup && cleanupAt && !amEntryIsCloudinary(e) && !allowed.has(e)) {
                dropped++; tomb.add(String(e)); return;
            }
            push(e);
        });
        (localList || []).forEach(e => { if (removedAfterLocalSync(e)) { dropped++; return; } if (!amEntryIsTombstoned(e, tomb) && !amEntryIsBlockedCloud(e)) push(e); });
        return out;
    };
    /* CLOUDFLARE LIBRARY SYNC: deleted playlist tombstone — delete ki hui
       playlist merge me wapas nahi aayegi (re-create par tombstone clear) */
    const deletedPlaylists = { ...(cloudLib.deletedPlaylists || {}), ...(localLib.deletedPlaylists || {}) };
    const playlists = {};
    const plNames = new Set([...Object.keys(cloudLib.playlists || {}), ...Object.keys(localLib.playlists || {})]);
    plNames.forEach(name => {
        if (deletedPlaylists[name]) { dropped++; return; }
        playlists[name] = mergeList((cloudLib.playlists || {})[name], (localLib.playlists || {})[name], 'playlist:' + name);
    });
    const byKey = new Map();
    [...recentCloud, ...(Array.isArray(localLib.recentlyAdded) ? localLib.recentlyAdded : [])].forEach(e => {
        if (e && e.key && !amEntryIsTombstoned(e, tomb) && !amEntryIsBlockedCloud(e) &&
            (!byKey.has(e.key) || (e.addedAt || 0) > (byKey.get(e.key).addedAt || 0))) byKey.set(e.key, e);
    });
    /* BLOCKED CLOUD SONG: block list vault ke saath travel karegi */
    const blockedUnion = amLoadBlockedCloud();
    [cloudLib.blockedCloudSongs, localLib.blockedCloudSongs].forEach(rec => {
        if (!rec) return;
        (rec.names || []).forEach(n => { const v = amNormSongName(n); if (v) blockedUnion.names.add(v); });
        (rec.cloudIds || []).forEach(id => { if (id) blockedUnion.cloudIds.add(String(id)); });
        (rec.urls || []).forEach(u => { if (u) blockedUnion.urls.add(String(u)); });
    });
    /* CLOUDFLARE LIBRARY SYNC: songCatalog = har library/playlist/fav/
       downloaded/recent gaane ka data (name/artist/img/url/ids), taaki
       dusre device par sirf key nahi, gaana bhi mile. downloadedKeys =
       downloaded ke portable keys (numeric index device-specific hai). */
    const songCatalog = { ...(cloudLib.songCatalog || {}), ...(localLib.songCatalog || {}) };
    Object.keys(songCatalog).forEach(k => {
        if (amEntryIsTombstoned(k, tomb) || amEntryIsBlockedCloud(songCatalog[k]) || amEntryIsBlockedCloud(k)) delete songCatalog[k];
    });
    const downloadedKeys = [...new Set([...(cloudLib.downloadedKeys || []), ...(localLib.downloadedKeys || [])])]
        .filter(k => k && !amEntryIsTombstoned(k, tomb) && !amEntryIsBlockedCloud(k) &&
            !(removedEntries['downloaded:' + k] && !(localLib.downloadedKeys || []).includes(k)));
    const playlistThumbs = { ...(cloudLib.playlistThumbs || {}), ...(localLib.playlistThumbs || {}) };
    Object.keys(deletedPlaylists).forEach(n => delete playlistThumbs[n]);
    const merged = {
        songs: mergeList(cloudLib.songs, localLib.songs, 'songs'),
        favourites: mergeList(cloudLib.favourites, localLib.favourites, 'favourites'),
        playlists,
        playlistThumbs,
        downloaded: localLib.downloaded || [],
        downloadedKeys,
        songCatalog,
        deletedPlaylists,
        removedEntries,
        recentlyAdded: [...byKey.values()].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).slice(0, 50),
        tombstones: [...tomb],
        blockedCloudSongs: { names: [...blockedUnion.names], cloudIds: [...blockedUnion.cloudIds], urls: [...blockedUnion.urls] },
        cleanupDoneAt: localLib.cleanupDoneAt || cloudLib.cleanupDoneAt || cleanupAt || undefined,
        syncUpdatedAt: Math.max(cloudLib.syncUpdatedAt || 0, localLib.syncUpdatedAt || 0) || undefined
    };
    return { merged, dropped, tombstones: tomb };
}

/* =====================================================================
   CLOUDFLARE LIBRARY SYNC (Vijay 2026-12-31)
   Library me kuchh bhi add/remove ho — songs, playlists, playlist ke
   gaane, favourites, downloaded, recently added, covers — sab
   Cloudflare vault (VAULT_URL, key: userLibrary) me sync rahega.
   Pehle sirf keys jaati thi, gaane ka data nahi; pull bhi sirf tab
   hota tha jab cloud me playlist ho. Ab:
   - songCatalog: har referenced gaane ka data saath jata hai
   - downloadedKeys: downloaded ke portable keys
   - pending flag + retry (offline queue), response status check
   - pull hamesha merge (playlists hon ya na hon), tombstone/blocked
     (Jhalak + non-cloud cleanup) respected
   - library push forceOverwrite: removals/deleted playlists bhi stick
     (pull pehle ho chuka ho tabhi; warna pehle pull-merge, phir push)
   Search: CLOUDFLARE LIBRARY SYNC */
const AM_VAULT_PENDING_KEY = 'am_vault_pending_v1';
const AM_VAULT_SYNCED_KEY = 'am_vault_last_synced_at';
let _amVaultPullDone = false;
let _amVaultPushing = false;
let _amVaultRetryMs = 5000;
function amVaultSetPending(v) {
    try { v ? localStorage.setItem(AM_VAULT_PENDING_KEY, '1') : localStorage.removeItem(AM_VAULT_PENDING_KEY); } catch (e) {}
}
function amVaultPending() {
    try { return localStorage.getItem(AM_VAULT_PENDING_KEY) === '1'; } catch (e) { return false; }
}
/* Library ke har referenced gaane ka data catalog me bharo */
function amBuildSongCatalog() {
    if (typeof userLibrary === 'undefined' || !userLibrary) return;
    if (!userLibrary.songCatalog || typeof userLibrary.songCatalog !== 'object') userLibrary.songCatalog = {};
    const byKey = new Map();
    try {
        (typeof playlist !== 'undefined' ? playlist : []).forEach(song => {
            if (!song) return;
            const k = (typeof getSongKey === 'function') ? getSongKey(song) : (song.url || song.name);
            if (k && !byKey.has(String(k))) byKey.set(String(k), song);
            if (song.url && !byKey.has(String(song.url))) byKey.set(String(song.url), song);
        });
    } catch (e) {}
    const referenced = new Set();
    const collect = (list) => (list || []).forEach(e => {
        if (typeof e === 'number') {
            const song = (typeof playlist !== 'undefined') ? playlist[e] : null;
            const k = song && ((typeof getSongKey === 'function') ? getSongKey(song) : song.url);
            if (k) referenced.add(String(k));
        } else if (e) referenced.add(String(e));
    });
    collect(userLibrary.songs); collect(userLibrary.favourites);
    Object.values(userLibrary.playlists || {}).forEach(collect);
    (userLibrary.recentlyAdded || []).forEach(e => { if (e && e.key) referenced.add(String(e.key)); });
    /* downloaded: numeric index -> portable key */
    const dlKeys = new Set(userLibrary.downloadedKeys || []);
    (userLibrary.downloaded || []).forEach(i => {
        const song = (typeof playlist !== 'undefined') ? playlist[i] : null;
        const k = song && ((typeof getSongKey === 'function') ? getSongKey(song) : song.url);
        if (k) { dlKeys.add(String(k)); referenced.add(String(k)); }
    });
    userLibrary.downloadedKeys = [...dlKeys];
    referenced.forEach(k => {
        const song = byKey.get(k);
        const recent = (userLibrary.recentlyAdded || []).find(e => e && String(e.key) === k);
        const src = song || recent;
        if (!src) return;
        if (amIsBlockedCloudSong(src)) { delete userLibrary.songCatalog[k]; return; }
        const url = (src.url && !/^(blob:|data:)/i.test(src.url)) ? src.url : '';
        userLibrary.songCatalog[k] = {
            name: src.name || '', artist: src.artist || '', img: src.img || '',
            url, saavnId: src.saavnId || '', isHybrid: !!src.isHybrid,
            isCloudinary: !!src.isCloudinary, cloudId: src.cloudId || '',
            isDrive: !!src.isDrive, driveId: src.driveId || '',
            localId: src.localId || '', addedAt: src.addedAt || (recent && recent.addedAt) || undefined
        };
    });
    /* Jo gaana library se hat gaya, uska catalog bhi hatao (removal sync) */
    Object.keys(userLibrary.songCatalog).forEach(k => { if (!referenced.has(k)) delete userLibrary.songCatalog[k]; });
}
/* Pull ke baad catalog wale gaane playlist me lao taaki keys resolve hon */
function amHydrateCatalogSongs() {
    if (typeof userLibrary === 'undefined' || !userLibrary || typeof playlist === 'undefined') return 0;
    const catalog = userLibrary.songCatalog || {};
    const have = new Set();
    playlist.forEach(song => {
        if (!song) return;
        const k = (typeof getSongKey === 'function') ? getSongKey(song) : (song.url || song.name);
        if (k) have.add(String(k));
        if (song.url) have.add(String(song.url));
    });
    let added = 0;
    Object.entries(catalog).forEach(([k, e]) => {
        if (!e || have.has(k) || (e.url && have.has(String(e.url)))) return;
        if (amEntryIsBlockedCloud(e) || amEntryIsBlockedCloud(k)) return;
        playlist.push({ name: e.name || 'Unknown', artist: e.artist || '', img: e.img || defaultImg,
            url: e.url || '', saavnId: e.saavnId || '', isHybrid: !!e.isHybrid,
            isCloudinary: !!e.isCloudinary, cloudId: e.cloudId || undefined,
            isDrive: !!e.isDrive, driveId: e.driveId || undefined,
            localId: e.localId || undefined, addedAt: e.addedAt });
        have.add(k); if (e.url) have.add(String(e.url)); added++;
    });
    /* downloadedKeys -> is device ke numeric indices */
    if (Array.isArray(userLibrary.downloadedKeys) && userLibrary.downloadedKeys.length) {
        const idxs = new Set(userLibrary.downloaded || []);
        userLibrary.downloadedKeys.forEach(k => {
            const i = (typeof resolveSongIndex === 'function') ? resolveSongIndex(k) : -1;
            if (i !== -1) idxs.add(i);
        });
        userLibrary.downloaded = [...idxs];
    }
    if (added && typeof savePlaylistToDisk === 'function') savePlaylistToDisk();
    return added;
}
/* Har save par pichhli saved library se diff: jo hata, uska removal
   tombstone; jo wapas add hua, uska tombstone clear */
function amTrackRemovals(prev) {
    if (!prev || typeof userLibrary === 'undefined' || !userLibrary) return;
    if (!userLibrary.removedEntries) userLibrary.removedEntries = {};
    const diff = (scope, prevList, currList) => {
        const curr = new Set((currList || []).map(e => String(e && e.key ? e.key : e)));
        (prevList || []).forEach(e => {
            const k = String(e && e.key ? e.key : e);
            if (!curr.has(k)) userLibrary.removedEntries[scope + ':' + k] = Date.now();
        });
        curr.forEach(k => { delete userLibrary.removedEntries[scope + ':' + k]; });
    };
    diff('songs', prev.songs, userLibrary.songs);
    diff('favourites', prev.favourites, userLibrary.favourites);
    diff('downloaded', prev.downloadedKeys, userLibrary.downloadedKeys);
    diff('recentlyAdded', prev.recentlyAdded, userLibrary.recentlyAdded);
    const plNames = new Set([...Object.keys(prev.playlists || {}), ...Object.keys(userLibrary.playlists || {})]);
    plNames.forEach(n => diff('playlist:' + n, (prev.playlists || {})[n], (userLibrary.playlists || {})[n]));
}
async function amFlushVaultPush() {
    if (_amVaultPushing) return;
    if (!_amVaultPullDone) {
        /* Pehle pull-merge, phir push — stale device cloud ko na kuchle */
        const ok = await pullFromCloudVault();
        if (!ok) { amScheduleVaultRetry(); return; }
    }
    _amVaultPushing = true;
    try {
        amBuildSongCatalog();
        const stamp = (typeof userLibrary !== 'undefined' && userLibrary.syncUpdatedAt) || Date.now();
        const payload = { metaCache: itunesMetaVault, forceOverwrite: true };
        if (typeof userLibrary !== 'undefined') payload.userLibrary = userLibrary;
        try { if (Array.isArray(recentSearchedSongs)) payload.searchHistory = recentSearchedSongs; } catch (e) {}
        try { if (canvasVault && typeof canvasVault === 'object') payload.canvasVault = canvasVault; } catch (e) {}
        const res = await fetch(VAULT_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            keepalive: true
        });
        if (!res.ok) throw new Error('vault ' + res.status);
        _amVaultRetryMs = 5000;
        try { localStorage.setItem(AM_VAULT_SYNCED_KEY, String(stamp)); } catch (e) {}
        if (!userLibrary.syncUpdatedAt || userLibrary.syncUpdatedAt <= stamp) amVaultSetPending(false);
        console.log("☁️ Library synced to Cloudflare!");
    } catch (e) {
        console.warn("Vault push failed, retry queued:", e);
        amVaultSetPending(true);
        amScheduleVaultRetry();
    } finally { _amVaultPushing = false; }
}
function amScheduleVaultRetry() {
    clearTimeout(vaultSyncTimer);
    vaultSyncTimer = setTimeout(amFlushVaultPush, _amVaultRetryMs);
    _amVaultRetryMs = Math.min(_amVaultRetryMs * 2, 60000);
}
function pushToCloudVault(includeLibrary = true, forceOverwrite = false) {
    if (!includeLibrary) {
        /* Sirf metaCache (iTunes stamps): library ko haath mat lagao */
        clearTimeout(vaultSyncTimer);
        vaultSyncTimer = setTimeout(async () => {
            try {
                const res = await fetch(VAULT_URL, {
                    method: "POST", headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ metaCache: itunesMetaVault, forceOverwrite: false })
                });
                if (!res.ok) throw new Error('vault ' + res.status);
            } catch (e) { console.warn("Meta vault push skipped:", e); }
        }, 1000);
        return;
    }
    amVaultSetPending(true);
    clearTimeout(vaultSyncTimer);
    vaultSyncTimer = setTimeout(amFlushVaultPush, 800); /* debounce */
}
window.addEventListener('online', () => { if (amVaultPending()) amFlushVaultPush(); });
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && amVaultPending()) amFlushVaultPush();
});

async function pullFromCloudVault() {
    try {
        const res = await fetch(`${VAULT_URL}?t=${Date.now()}`);
        if (!res.ok) return false;
        const data = await res.json();
        if (data.metaCache && typeof data.metaCache === 'object') {
            itunesMetaVault = { ...data.metaCache, ...itunesMetaVault };
            localStorage.setItem('itunes_meta_vault_v1', JSON.stringify(itunesMetaVault));
        }
        if (data.userLibrary && typeof data.userLibrary === 'object') {
            /* CLOUDFLARE LIBRARY SYNC: playlists hon ya na hon, poori
               library merge hogi — songs/favourites/downloaded/recent/
               covers/catalog sab. Tombstone/blocked respected. */
            const { merged, dropped } = amMergeVaultLibrary(data.userLibrary, userLibrary);
            userLibrary = merged;
            amSaveTombstones(new Set(userLibrary.tombstones || []));
            amBuildSongCatalog();
            const hydrated = amHydrateCatalogSongs();
            localStorage.setItem('userLibrary', JSON.stringify(userLibrary));
            console.log(`✅ Library merged from Cloudflare (${Object.keys(userLibrary.playlists || {}).length} playlists, ${(userLibrary.songs || []).length} songs, +${hydrated} catalog songs)`);
            if (dropped > 0) amVaultSetPending(true);
            if (typeof renderPlaylist === 'function') renderPlaylist();
            if (typeof renderHomeScreen === 'function') renderHomeScreen();
            if (document.getElementById('library-screen')?.style.display === 'block' &&
                typeof renderLibraryContent === 'function' && !window.__amLibDetailOpen) {
                renderLibraryContent(window._amLibView || 'home', { explicit: true });
            }
        }
        _amVaultPullDone = true;
        if (amVaultPending()) { clearTimeout(vaultSyncTimer); vaultSyncTimer = setTimeout(amFlushVaultPush, 800); }
        return true;
    } catch (e) {
        console.warn("Vault pull failed:", e);
        return false;
    }
}


async function startCloudSync(forceRetryUnstamped = false) {
    console.log("⚡️ Cloud Sync: Checking Vault & Cloudinary...");
    try {
        // Sabse pehle Cloudflare se purane iTunes covers aur playlists uthao
        await pullFromCloudVault();

        const res = await fetch(`https://res.cloudinary.com/${CLOUD_ACC_NAME}/video/list/music.json?cb=${Date.now()}`);
        const data = await res.json();
        const resources = data.resources || [];

        window.cloudMusicCache = [];
        let newStampsCount = 0;

        for (let file of resources) {
            let rawName = file.public_id.split('/').pop();
            let cleanName = rawName.replace(/_[a-z0-9]{6,8}$/i, '')
                .replace(/_/g, ' ')
                .replace(/\b(320kbps|bayfub|p0lb2t|mp3|kbps|download)\b/gi, '')
                .trim();

            const songUrl = `https://res.cloudinary.com/${CLOUD_ACC_NAME}/video/upload/v${file.version}/${file.public_id}.${file.format}`;
            const vaultKey = file.public_id;

            /* BLOCKED CLOUD SONG: ye Cloudinary gaana sync me skip —
               dobara kabhi library me nahi aayega */
            if (amIsBlockedCloudSong({ name: cleanName, url: songUrl, isCloudinary: true, cloudId: vaultKey })) {
                amRecordBlockedCloudSong({ name: cleanName, url: songUrl, isCloudinary: true, cloudId: vaultKey });
                continue;
            }

            // Check karo kya is gaane ka iTunes stamp pehle se Vault mein saved hai?
            let meta = itunesMetaVault[vaultKey];

            if (!meta || (forceRetryUnstamped && meta.artist === "Cloud Source")) {
                // Sirf naye gaano ke liye iTunes call hogi (Zero IP Block!)
                meta = await fetchMusicMeta(null, cleanName);

                if (meta && meta.artist && meta.artist !== "Cloud Source") {
                    itunesMetaVault[vaultKey] = meta;
                    localStorage.setItem('itunes_meta_vault_v1', JSON.stringify(itunesMetaVault));
                    newStampsCount++;
                }

                // 1.1 sec gap taaki Apple IP block na kare
                await new Promise(r => setTimeout(r, 1100));
            }

            const cloudEntry = {
                name: meta?.title || cleanName,
                artist: meta?.artist || "Cloud Source",
                img: meta?.artwork || defaultImg,
                url: songUrl,
                isCloudinary: true,
                cloudId: vaultKey
            };

            /* BLOCKED CLOUD SONG: iTunes stamp wala naam match kare to bhi skip */
            if (amIsBlockedCloudSong(cloudEntry)) {
                amRecordBlockedCloudSong(cloudEntry);
                continue;
            }

            window.cloudMusicCache.push(cloudEntry);

            const existingIdx = playlist.findIndex(p => p.url === songUrl);
            if (existingIdx === -1) {
                playlist.push(cloudEntry);
            } else {
                // Bina delete kiye unstamped gaane ka naam/cover update kar do
                playlist[existingIdx].name = cloudEntry.name;
                playlist[existingIdx].artist = cloudEntry.artist;
                playlist[existingIdx].img = cloudEntry.img;
            }
        }

        savePlaylistToDisk();
        if (newStampsCount > 0) pushToCloudVault(false);

        if (typeof SongMindEngine !== "undefined") SongMindEngine.tagLibrary(playlist);
        renderPlaylist();
        if (typeof renderHomeScreen === "function") renderHomeScreen();
        if (document.getElementById('library-screen')?.style.display === 'block') {
            renderLibraryContent('playlists');
        }
        console.log("✅ Cloud Sync Complete!");
    } catch (e) {
        console.error("❌ Cloud Injection Error:", e);
    }
}





// IMPORTANT: App load par sync start karo (Sirf ek baar rehna chahiye)
window.addEventListener('load', startCloudSync);

/* ===  RECENT SEARCHED SONGS HISTORY (MAX 15 + CLOUDFLARE SYNC) === */
let recentSearchedSongs = JSON.parse(localStorage.getItem('am_recent_searched_songs_v1') || '[]');

function addSongToSearchHistory(songObj) {
    if (!songObj || !songObj.name) return;
    const entry = {
        name: songObj.name,
        artist: songObj.artist || 'Unknown',
        url: songObj.url || '',
        img: songObj.img || defaultImg,
        isHybrid: !!songObj.isHybrid,
        isCloudinary: !!songObj.isCloudinary,
        isDrive: !!songObj.isDrive,
        driveId: songObj.driveId || '',
        saavnId: songObj.saavnId || ''
    };

    // Duplicate hatao (same url ya same name+artist)
    recentSearchedSongs = recentSearchedSongs.filter(item =>
        (entry.url && item.url) ? item.url !== entry.url : item.name.toLowerCase() !== entry.name.toLowerCase()
    );

    // Sabse upar dalo aur max 15 rakho (16th aate hi 1st/oldest out)
    recentSearchedSongs.unshift(entry);
    if (recentSearchedSongs.length > 15) recentSearchedSongs = recentSearchedSongs.slice(0, 15);

    localStorage.setItem('am_recent_searched_songs_v1', JSON.stringify(recentSearchedSongs));

    // Cloudflare KV Vault mein bhi background save karo
    fetch(VAULT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ searchHistory: recentSearchedSongs })
    }).catch(() => {});
}

// App load par Cloudflare KV se searchHistory bhi sync kar lo
fetch(`${VAULT_URL}?t=${Date.now()}`)
    .then(r => r.ok ? r.json() : null)
    .then(d => {
        if (d && Array.isArray(d.searchHistory) && d.searchHistory.length > 0) {
            recentSearchedSongs = d.searchHistory.slice(0, 15);
            localStorage.setItem('am_recent_searched_songs_v1', JSON.stringify(recentSearchedSongs));
        }
    }).catch(() => {});

function renderRecentSearchHistoryTray(tray) {
    if (!tray) return;
    if (!recentSearchedSongs || recentSearchedSongs.length === 0) {
        tray.innerHTML = '<div style="padding:100px 40px; text-align:center; color:#555; font-size:15px; font-weight:500;"> Search JioSaavn, Audius & Cloud...</div>';
        return;
    }

    tray.innerHTML = `
        <div style="padding: 58px 20px 10px 20px; display: flex; justify-content: space-between; align-items: center;">
            <h2 style="color: #ffffff; font-size: 20px; font-weight: 800; margin: 0; letter-spacing: -0.4px;">Recently Searched</h2>
            <span onclick="clearRecentSearchHistory()" style="color: #ff3b30; font-size: 13px; font-weight: 600; cursor: pointer;">Clear</span>
        </div>
        <div id="recent-search-history-list" style="height: auto !important; max-height: none !important; overflow: visible !important; padding-bottom: 120px !important;"></div>
    `;

    const listEl = document.getElementById('recent-search-history-list');
    recentSearchedSongs.forEach((song) => {
        renderSearchRow(song.name, song.artist, song.img || defaultImg, song, 'cloudinary', listEl);
    });
}


function clearRecentSearchHistory() {
    recentSearchedSongs = [];
    localStorage.setItem('am_recent_searched_songs_v1', '[]');
    fetch(VAULT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ searchHistory: [] })
    }).catch(() => {});
    renderRecentSearchHistoryTray(document.getElementById('global-search-results'));
}


/* ============================================================================
    HYBRID ONLINE ENGINE (JIOSAAVN 320KBPS + AUDIUS + YOUTUBE BRAIN)
   ============================================================================ */
const SAAVN_MIRRORS = [
    'https://saavn.sumit.co/api/search/songs',
    'https://jiosaavn-api-privatecvc2.vercel.app/search/songs',
    'https://jiosavan-api-with-playlist.vercel.app/api/search/songs',
    'https://saavn.dev/api/search/songs'
];

const AUDIUS_MIRRORS = [
    'https://discoveryprovider.audius.co',
    'https://discoveryprovider2.audius.co'
];

const PIPED_YT_MIRRORS = [
    'https://pipedapi.kavin.rocks',
    'https://pipedapi.adminforge.de',
    'https://api.piped.projectsegfau.lt'
];

const INVIDIOUS_YT_MIRRORS = [
    'https://inv.nadeko.net',
    'https://yt.artemislena.eu',
    'https://invidious.nerdvpn.de'
];

async function fetchJsonWithTimeout(url, ms = 6000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
        const res = await fetch(url, { signal: ctrl.signal });
        clearTimeout(timer);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return await res.json();
    } catch (e) {
        clearTimeout(timer);
        throw e;
    }
}

function decodeEntitiesSafe(str) {
    if (!str) return '';
    const t = document.createElement('textarea');
    t.innerHTML = str;
    return t.value;
}

function parseSaavnSongItem(item) {
    const downloads = item.downloadUrl || [];
    const bestAudio = downloads.find(d => d.quality === '320kbps')
        || downloads.find(d => d.quality === '160kbps')
        || downloads[downloads.length - 1];
    const images = item.image || [];
    const bestImg = images.find(i => i.quality === '500x500')
        || images.find(i => i.quality === '150x150')
        || images[images.length - 1];
    const artists = item.artists?.primary?.map(a => a.name).join(', ')
        || item.primaryArtists
        || item.subtitle
        || 'JioSaavn Artist';

    const rawUrl = bestAudio?.url || bestAudio?.link || '';
    const rawImg = bestImg?.url || bestImg?.link || defaultImg;

    return {
        name: decodeEntitiesSafe(item.name || item.title || 'Untitled'),
        artist: decodeEntitiesSafe(artists),
        url: rawUrl.replace(/^http:\/\//i, 'https://'),
        img: rawImg.replace(/^http:\/\//i, 'https://').replace('150x150', '500x500'),
        playCount: Number(item.playCount || item.play_count || 0),
        year: item.year || '',
        /* MANAGER JUNK FILTER (2026-12-31): compilation-album aur
           1-min-mix wale search-result gaane pehchanne ke liye */
        album: decodeEntitiesSafe((item.album && item.album.name) || ''),
        duration: Number(item.duration || 0),
        language: item.language || '',
        isHybrid: true,
        hybridSource: 'JioSaavn 320k',
        saavnId: item.id
    };

}

async function searchJioSaavnTracks(query, limit = 15) {
    const mirrorPromises = SAAVN_MIRRORS.map(async (base) => {
        const json = await fetchJsonWithTimeout(`${base}?query=${encodeURIComponent(query)}&limit=${limit}`, 6000);
        const list = json?.data?.results || json?.results || [];
        if (!Array.isArray(list) || list.length === 0) throw new Error('Empty');
        const parsed = list.map(parseSaavnSongItem).filter(s => s.url);
        if (parsed.length === 0) throw new Error('No playable URL');
        return parsed;
    });

    try {
        return await Promise.any(mirrorPromises);
    } catch (e) {}

    for (const base of SAAVN_MIRRORS) {
        try {
            const globalUrl = base.replace('/search/songs', '/search');
            const json = await fetchJsonWithTimeout(`${globalUrl}?query=${encodeURIComponent(query)}`, 5500);
            const list = json?.data?.songs?.results || json?.songs?.results || [];
            const parsed = list.map(parseSaavnSongItem).filter(s => s.url);
            if (parsed.length > 0) return parsed;
        } catch (e) {}
    }
    return [];
}

async function searchAudiusTracks(query, limit = 8) {
    for (const node of AUDIUS_MIRRORS) {
        try {
            const json = await fetchJsonWithTimeout(`${node}/v1/tracks/search?query=${encodeURIComponent(query)}&limit=${limit}&app_name=AppleMusicPro`, 5500);
            const list = json?.data || [];
            if (!Array.isArray(list)) continue;

            return list.map(t => ({
                name: t.title || 'Untitled',
                artist: t.user?.name || 'Audius Artist',
                url: `${node}/v1/tracks/${t.id}/stream?app_name=AppleMusicPro`,
                img: t.artwork?.['480x480'] || t.artwork?.['150x150'] || defaultImg,
                isHybrid: true,
                hybridSource: 'Audius'
            }));
        } catch (e) {}
    }
    return [];
}

/* ===  YOUTUBE CONSENSUS + POPULARITY → JIOSAAVN 320KBPS ENGINE === */
function deduplicateSaavnWords(str) {
    const seen = new Set();
    return (str || '')
        .split(/\s+/)
        .filter(w => {
            const low = w.toLowerCase().replace(/[^a-z0-9]/g, '');
            if (!low || seen.has(low)) return false;
            seen.add(low);
            return true;
        })
        .join(' ');
}

const CURRENT_YEAR = new Date().getFullYear();

function buildSaavnQueryFromYt(rawTitle = "", channelTitle = "") {
    let clean = decodeEntitiesSafe(rawTitle).split(/\s*[|\•\—]\s*/)[0];
    clean = clean.replace(/[\(\[\{][^)\]\}]*(official|video|audio|lyrical|lyrics|full|song|hd|4k|8k|mv|status|remix|cover|lofi|slowed|reverb|bass|boosted|teaser|promo|visualizer|live|unplugged|original)[^)\]\}]*[\)\]\}]/gi, " ");
    clean = clean.replace(/\b(official|video|audio|lyrical|lyrics|full|song|songs|new|latest|punjabi|hindi|haryanvi|hd|4k|8k|mv|status|whatsapp|reel|shorts|feat|ft\.?|prod\.?|by|music|records|label|t-series|zee|sony|tips|yrf|saregama|speed|white hill|desire|original)\b/gi, " ");
    clean = clean.replace(/[^\w\s&'-]/g, " ").replace(/\s+/g, " ").trim();

    if (clean.split(" ").length < 2 && channelTitle) {
        const ch = decodeEntitiesSafe(channelTitle).replace(/\b(official|music|records|vevo|topic|channel|entertainment)\b/gi, "").trim();
        if (ch) clean = `${clean} ${ch}`.trim();
    }
    return deduplicateSaavnWords(clean.slice(0, 60).trim());
}

function extractYtConsensusQuery(queries = []) {
    if (queries.length < 2) return queries[0] || "";
    const freq = new Map();
    queries.slice(0, 6).forEach(q => {
        const words = new Set(q.toLowerCase().split(/\s+/).filter(w => w.length > 2));
        words.forEach(w => freq.set(w, (freq.get(w) || 0) + 1));
    });
    return Array.from(freq.entries())
        .filter(([, count]) => count >= 2)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([w]) => w)
        .join(" ")
        .trim();
}

async function searchByLyricsOrYouTube(query, limit = 6) {
    if (!query || query.trim().length < 3) return [];
    const words = query.trim().split(/\s+/).length;
    const trackMap = new Map();

    // 1. LRCLIB exact lyric search
    if (words >= 3) {
        try {
            const lrcRes = await fetchJsonWithTimeout(
                `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`,
                4500
            );
            if (Array.isArray(lrcRes) && lrcRes.length > 0) {
                const top = lrcRes.slice(0, 4);
                await Promise.all(
                    top.map(async (item, idx) => {
                        const cleanQ = `${item.trackName || ""} ${item.artistName || ""}`.trim();
                        if (!cleanQ) return;
                        const list = await searchJioSaavnTracks(cleanQ, 2).catch(() => []);
                        list.forEach((tr, rIdx) => {
                            const yearNum = Number(tr.year) || CURRENT_YEAR;
                            const yearBonus = Math.max(0, Math.min(30, (CURRENT_YEAR - yearNum) * 3));
                            const score = 200 + Math.log10((tr.playCount || 0) + 1) * 18 + yearBonus - idx * 15 - rIdx * 8;
                            const ex = trackMap.get(tr.url);
                            if (!ex || score > ex.score) {
                                trackMap.set(tr.url, { ...tr, score, hybridSource: "Exact Lyric" });
                            }
                        });
                    })
                );
                if (trackMap.size > 0) {
                    return Array.from(trackMap.values()).sort((a, b) => b.score - a.score);
                }
            }
        } catch (e) {}
    }

    // 2. Dual YouTube Consensus ("lyrics" + "original") + Oldest Upload Priority
    try {
        const [ytLyricsData, ytOrigData] = await Promise.all([
            fetchJsonWithTimeout(`https://music-brain.v9kt5p79d4.workers.dev/yt-search?q=${encodeURIComponent(query + " lyrics")}`, 5000).catch(() => ({ items: [] })),
            fetchJsonWithTimeout(`https://music-brain.v9kt5p79d4.workers.dev/yt-search?q=${encodeURIComponent(query + " original")}`, 5000).catch(() => ({ items: [] }))
        ]);

        const rawItems = [
            ...(ytLyricsData?.items || []),
            ...(ytOrigData?.items || [])
        ];
        if (!rawItems.length) return [];

        const seenYt = new Set();
        const parsedYt = [];
        rawItems.forEach(it => {
            const id = it.id?.videoId || it.snippet?.title || "";
            if (!id || seenYt.has(id)) return;
            seenYt.add(id);

            const rawDate = it.snippet?.publishedAt;
            const ts = rawDate ? new Date(rawDate).getTime() : Infinity;
            const ytYear = rawDate ? new Date(rawDate).getFullYear() : "";
            const sq = buildSaavnQueryFromYt(it.snippet?.title, it.snippet?.channelTitle);
            if (sq) {
                parsedYt.push({ sq, ts: Number.isNaN(ts) ? Infinity : ts, ytYear });
            }
        });

        parsedYt.sort((a, b) => a.ts - b.ts);

        const saavnEntries = [];
        const seenQ = new Set();
        parsedYt.forEach(entry => {
            const k = entry.sq.toLowerCase();
            if (!seenQ.has(k)) {
                seenQ.add(k);
                saavnEntries.push(entry);
            }
        });

        const consensusQ = extractYtConsensusQuery(saavnEntries.map(e => e.sq));
        if (consensusQ && !seenQ.has(consensusQ.toLowerCase())) {
            saavnEntries.unshift({
                sq: consensusQ,
                ts: saavnEntries[0]?.ts || Infinity,
                ytYear: saavnEntries[0]?.ytYear || ""
            });
        }

        await Promise.all(
            saavnEntries.slice(0, limit).map(async (entry, qIdx) => {
                const list = await searchJioSaavnTracks(entry.sq, 3).catch(() => []);
                list.forEach((tr, rIdx) => {
                    const ageBonus = entry.ts !== Infinity ? Math.max(0, (6 - qIdx) * 9) : 0;
                    const popScore = Math.log10((tr.playCount || 0) + 1) * 16;
                    const rankScore = Math.max(0, (6 - qIdx) * 10) + Math.max(0, (3 - rIdx) * 7);
                    const total = popScore + rankScore + ageBonus;

                    const ex = trackMap.get(tr.url);
                    if (!ex || total > ex.score) {
                        trackMap.set(tr.url, {
                            ...tr,
                            ytYear: entry.ytYear || "",
                            score: total,
                            hybridSource: "YT Lyrics"
                        });
                    }
                });
            })
        );
        return Array.from(trackMap.values()).sort((a, b) => b.score - a.score);
    } catch (e) {
        return [];
    }
}



function cleanYtTitleForSaavn(rawTitle, channel = '') {
    if (!rawTitle) return null;
    let cleaned = decodeEntitiesSafe(rawTitle)
        .replace(/[\(\[\{](official\s*(music\s*)?video|official\s*audio|lyrical(\s*video)?|full\s*(video\s*)?song|4k|hd|8k|visualizer|live|remix|bass\s*boosted|slowed\s*\+?\s*reverb|audio|video|status|teaser|trailer|promo)[\)\]\}]/gi, '')
        .replace(/\|.*$/g, '')
        .replace(/\b(official\s*video|official\s*audio|full\s*song|lyrical\s*video|hd\s*video|4k\s*video)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();

    if (!cleaned || cleaned.length < 2) return null;

    let artist = decodeEntitiesSafe(channel || '')
        .replace(/\s*-\s*Topic$/i, '')
        .replace(/\b(VEVO|Official|Music|Records|T-Series|Sony Music India|Zee Music Company|Speed Records|YRF)\b/gi, '')
        .trim();

    let title = cleaned;
    if (cleaned.includes(' - ')) {
        const parts = cleaned.split(' - ').map(p => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
            if (!artist) artist = parts[0];
            title = parts[1];
        }
    }

    const searchTitle = title.replace(/\s*(ft\.|feat\.|featuring)\s+.*$/i, '').trim();
    return {
        title: searchTitle || cleaned,
        artist: artist || '',
        query: artist ? `${searchTitle} ${artist}` : searchTitle
    };
}

let ytUpNextQueue = JSON.parse(localStorage.getItem('am_locked_yt_queue_v1') || '[]');

let ytUpNextLoading = false;
let lastYtSeedTitle = '';
const ytSmartPlayedHistory = new Set();

function saveLockedSmartQueue() {
    try {
        localStorage.setItem('am_locked_yt_queue_v1', JSON.stringify(ytUpNextQueue));
    } catch (e) {}
}

function normalizeTrackTitleForHistory(title) {
    return (title || '')
        .toLowerCase()
        .replace(/\(.*?\)|\[.*?\]/g, '')
        .replace(/[^a-z0-9]/g, '')
        .trim();
}

function getCleanSearchSeedForSong(song) {
    const cleanTitle = (song.name || '')
        .replace(/\(.*?\)|\[.*?\]/g, '')
        .replace(/_/g, ' ')
        .trim();
    const rawArtist = (song.artist || '').trim();
    const validArtist = (!rawArtist || /cloud\s*source|unknown|local\s*storage|google\s*drive/i.test(rawArtist))
        ? ''
        : rawArtist.split(',')[0].trim();
    return {
        cleanTitle,
        validArtist,
        searchQuery: validArtist ? `${cleanTitle} ${validArtist}` : cleanTitle
    };
}

async function fetchYouTubeBrainSuggestions(song, appendMode = false) {
    if (!song) return;

    // Agar purana fetch chal raha tha aur naya fresh gaana aaya hai, toh usse overwrite karne ke liye request ID use karo
    const reqId = (window.__ytQueueReqId = (window.__ytQueueReqId || 0) + 1);
    ytUpNextLoading = true;
    lastYtSeedTitle = song.name || '';

    if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();

    const currNorm = normalizeTrackTitleForHistory(song.name);
    if (currNorm) ytSmartPlayedHistory.add(currNorm);

    const { cleanTitle, validArtist, searchQuery } = getCleanSearchSeedForSong(song);
    let rawList = [];

    // 1. Optional YouTube Data API v3
    const ytKey = localStorage.getItem('yt_api_key') || '';
    if (ytKey) {
        try {
            const ytRes = await fetchJsonWithTimeout(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&maxResults=15&q=${encodeURIComponent(searchQuery + ' song')}&key=${encodeURIComponent(ytKey)}`, 5500);
            rawList = (ytRes?.items || []).map(it => ({
                title: it.snippet?.title || '',
                channel: it.snippet?.channelTitle || ''
            }));
        } catch (e) {}
    }

    // 2. Piped YouTube Graph Mirrors
    if (rawList.length === 0) {
        for (const mirror of PIPED_YT_MIRRORS) {
            try {
                const sJson = await fetchJsonWithTimeout(`${mirror}/search?q=${encodeURIComponent(searchQuery + ' audio')}&filter=music_songs`, 4500);
                const first = (sJson?.items || []).find(i => i.url && i.url.includes('/watch?v='));
                const vid = first?.url?.split('v=')[1]?.split('&')[0];
                if (!vid) continue;
                const stJson = await fetchJsonWithTimeout(`${mirror}/streams/${vid}`, 4500);
                const rel = stJson?.relatedStreams || [];
                if (rel.length > 0) {
                    rawList = rel.slice(0, 18).map(r => ({ title: r.title || '', channel: r.uploaderName || '' }));
                    break;
                }
            } catch (e) {}
        }
    }

    // 3. Invidious YouTube Graph Mirrors
    if (rawList.length === 0) {
        for (const mirror of INVIDIOUS_YT_MIRRORS) {
            try {
                const sList = await fetchJsonWithTimeout(`${mirror}/api/v1/search?q=${encodeURIComponent(searchQuery + ' song')}&type=video`, 4500);
                const first = Array.isArray(sList) ? sList[0] : null;
                if (!first?.videoId) continue;
                const vMeta = await fetchJsonWithTimeout(`${mirror}/api/v1/videos/${first.videoId}`, 4500);
                const recs = vMeta?.recommendedVideos || [];
                if (recs.length > 0) {
                    rawList = recs.slice(0, 18).map(r => ({ title: r.title || '', channel: r.author || '' }));
                    break;
                }
            } catch (e) {}
        }
    }

    // 4. Guaranteed JioSaavn Engine Fallback (Works for Cloudinary, Drive & JioSaavn!)
    if (rawList.length === 0) {
        let targetSaavnId = song.saavnId || null;
        let resolvedArtist = validArtist;

        if (!targetSaavnId) {
            const seedMatches = await searchJioSaavnTracks(searchQuery, 2);
            if (seedMatches[0]) {
                targetSaavnId = seedMatches[0].saavnId;
                if (!resolvedArtist) resolvedArtist = seedMatches[0].artist.split(',')[0].trim();
            }
        }

        if (targetSaavnId) {
            for (const base of SAAVN_MIRRORS) {
                try {
                    const root = base.replace('/search/songs', '');
                    const sg = await fetchJsonWithTimeout(`${root}/songs/${targetSaavnId}/suggestions?limit=15`, 5000);
                    if (Array.isArray(sg?.data) && sg.data.length > 0) {
                        rawList = sg.data.map(it => ({
                            title: it.name || it.title || '',
                            channel: it.artists?.primary?.[0]?.name || resolvedArtist
                        }));
                        break;
                    }
                } catch (e) {}
            }
        }

        if (rawList.length === 0) {
            // Song title se keyword search MAT karo — sirf Artist ke popular gaane lao
            const safeArtist = (resolvedArtist || '').split(',')[0].trim();
            const fallbackQuery = safeArtist ? `${safeArtist} best songs` : 'trending bollywood romantic songs';
            const saavnFallback = await searchJioSaavnTracks(fallbackQuery, 18);

            // Current song ke keyword/remix/8D duplicates filter karo
            const currentWords = cleanTitle.toLowerCase().split(/\s+/).filter(w => w.length > 2);
            const filtered = saavnFallback.filter(t => {
                const low = (t.name || '').toLowerCase();
                if (/(8d audio|lyrical song|full video|reprise|slowed|reverb|karaoke|status)/i.test(low)) return false;
                const overlap = currentWords.filter(w => low.includes(w)).length;
                if (currentWords.length > 0 && overlap >= currentWords.length) return false;
                return true;
            });

            rawList = (filtered.length > 0 ? filtered : saavnFallback).map(t => ({
                title: t.name,
                channel: t.artist,
                preResolved: t
            }));
        }
    }


    const blockedNorms = new Set(ytSmartPlayedHistory);
    ytUpNextQueue.forEach(qItem => {
        const n = normalizeTrackTitleForHistory(qItem.title);
        if (n) blockedNorms.add(n);
    });

    // Current song ke words nikaalo (e.g. "casa", "tupka", "anthemo")
    const seedWords = cleanTitle.toLowerCase().split(/\s+/).filter(w => w.length > 2);

    const newlyAdded = [];
    for (const item of rawList) {
        const parsed = item.preResolved
            ? { title: item.preResolved.name, artist: item.preResolved.artist, query: `${item.preResolved.name} ${item.preResolved.artist}`, resolvedTrack: item.preResolved, img: item.preResolved.img }
            : cleanYtTitleForSaavn(item.title, item.channel);

        if (!parsed) continue;
        const lowTitle = (parsed.title || '').toLowerCase();

        // 1. Garbage / re-upload / lyrics videos block karo
        if (/(lyrics|lyrical|8d audio|slowed|reverb|status|karaoke|mashup|jukebox|full video)/i.test(lowTitle)) continue;

        // 2. Current song ke duplicate words block karo (e.g. "Casa Tupka Anthem" -> SKIP!)
        const matchCount = seedWords.filter(w => lowTitle.includes(w)).length;
        if (seedWords.length > 0 && matchCount >= Math.min(2, seedWords.length)) continue;

        const norm = normalizeTrackTitleForHistory(parsed.title);
        if (!norm || blockedNorms.has(norm)) continue;

        blockedNorms.add(norm);
        ytSmartPlayedHistory.add(norm);
        newlyAdded.push(parsed);
        if (newlyAdded.length >= 10) break;
    }


    // Agar beech mein user ne koi aur gaana chala diya ho toh purana response ignore karo
    if (reqId !== window.__ytQueueReqId) return;


    if (appendMode) {
        ytUpNextQueue = [...ytUpNextQueue, ...newlyAdded];
    } else {
        ytUpNextQueue = newlyAdded;
    }

    window.__smartQueueLocked = true;
    saveLockedSmartQueue();
    ytUpNextLoading = false;

    if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();

    // Background mein saare naye songs ki cover art aur 320kbps stream pre-load karo
    Promise.allSettled(newlyAdded.map(async (item) => {
        if (item.resolvedTrack) return;
        const matches = await searchJioSaavnTracks(item.query, 1);
        if (matches[0]) {
            item.resolvedTrack = matches[0];
            item.img = matches[0].img;
            item.artist = matches[0].artist || item.artist;
        }
    })).then(() => {
        saveLockedSmartQueue();
        if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
    });
}

async function playNextFromYouTubeBrain() { /* MINI NEXT NO MAXIMIZE GUARD: smart advance */
    return __amAdvanceNoMaximize(__playNextFromYouTubeBrainInner);
}
async function __playNextFromYouTubeBrainInner() {
    const currentSong = getCurrentlyPlayingSong();
    if (ytUpNextQueue.length === 0 && currentSong) {
        window.__smartQueueLocked = false;
        await fetchYouTubeBrainSuggestions(currentSong, false);
    }

    while (ytUpNextQueue.length > 0) {
        const nextItem = ytUpNextQueue.shift();
        saveLockedSmartQueue();
        if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();

        if (typeof showTempMessage === 'function') {
            showTempMessage(` Smart Shuffle: ${nextItem.title}`);
        }

        const picked = nextItem.resolvedTrack
            || (await searchJioSaavnTracks(nextItem.query, 3))[0]
            || (await searchAudiusTracks(nextItem.query, 2))[0];

        if (picked) {
            const existingIdx = playlist.findIndex(p => p && p.url === picked.url);
            window.__playingFromSmartQueue = true;

            if (existingIdx !== -1) {
                window.__tempPlayingSong = null;
                currentIndex = existingIdx;
                loadSong(currentIndex);
            } else {
                // Library mein add mat karo — temporarily bajao!
                window.__tempPlayingSong = picked;
                playTemporaryOutsideSong(picked);
            }
            return true;
        }
    }
    return false;
}








// ==========================================
// 3. GOOGLE PICKER & CALLBACK
// ==========================================
// ==========================================
// 3. UPDATED GOOGLE PICKER & SCANNER
// ==========================================

function createPicker(mode = 'file') {
    if (!accessToken) {
        handleAuthClick(); 
        return;
    }

    let view;
    if (mode === 'folder') {
        // 📂 Folder selection view
        view = new google.picker.DocsView(google.picker.ViewId.FOLDERS);
        view.setSelectFolderEnabled(true);
    } else {
        // 🎵 Audio files view + Multiselect enabled
        view = new google.picker.View(google.picker.ViewId.DOCS);
        view.setMimeTypes("audio/mpeg,audio/mp3,audio/wav,audio/x-m4a");
    }

    const picker = new google.picker.PickerBuilder()
        .enableFeature(google.picker.Feature.NAV_HIDDEN)
        .enableFeature(google.picker.Feature.MULTISELECT_ENABLED) // ✅ Ab ek saath kai gaane select kar sakte ho
        .setDeveloperKey(API_KEY)
        .setOAuthToken(accessToken)
        .addView(view)
        .setCallback(pickerCallback)
        .build();
    picker.setVisible(true);
}

async function pickerCallback(data) {
    if (data.action === google.picker.Action.PICKED) {
        // Multi-select handling
        for (const doc of data.docs) {
            if (doc.mimeType === "application/vnd.google-apps.folder") {
                scanDriveFolder(doc.id, doc.name);
            } else {
                //  Master Cleaning for Single File
                let cleanName = doc.name.replace(/\.[^/.]+$/, "").replace(/_/g, ' ').trim();
                
                // Direct Play from Picker (Passing ID so it plays immediately)
                fetchMusicMeta(doc.id, cleanName);
            }
        }
    }
}

async function scanDriveFolder(folderId, folderName) {
    showTempMessage(` Deep Scanning: ${folderName}`);
    
    try {
        const url = `https://www.googleapis.com/drive/v3/files?q='${folderId}'+in+parents+and+mimeType+contains+'audio/'&fields=files(id,name)&key=${API_KEY}`;
        
        const response = await fetch(url, {
            headers: { 'Authorization': `Bearer ${accessToken}` }
        });
        
        const data = await response.json();
        
        if (data.error) {
            if (data.error.status === "UNAUTHENTICATED") {
                accessToken = null;
                handleAuthClick();
                return;
            }
            throw new Error(data.error.message);
        }

        const files = data.files;
        if (!files || files.length === 0) {
            showTempMessage("Folder khali hai, bhai!");
            return;
        }

        const newFiles = files.filter(f => !playlist.some(p => p.driveId === f.id));
        showTempMessage(` Found ${newFiles.length} new tracks!`);

        for (const file of newFiles) {
            //  4-WORD PREP: Underscores hatao aur clean name nikalo
            let cleanName = file.name.replace(/\.[^/.]+$/, "").replace(/_/g, ' ').trim();
            
            // 🟢 Skeleton Entry (Loading View)
            const skeletonEntry = {
                name: cleanName,
                artist: " Matching on iTunes...",
                img: "https://upload.wikimedia.org/wikipedia/commons/b/b1/Loading_icon.gif",
                isDrive: true,
                driveId: file.id,
                isGhost: true 
            };
            
            amClearTombstoneForSong(skeletonEntry); /* NONCLOUD: explicit Drive import */
            playlist.unshift(skeletonEntry);
            if (!Array.isArray(userLibrary.songs)) userLibrary.songs = [];
            if (!userLibrary.songs.includes(`drive:${file.id}`)) userLibrary.songs.unshift(`drive:${file.id}`);
            saveLibraryToDisk();
            renderPlaylist(); 

            //  MASTER ENGINE SYNC (4-Word Deep Scan Mode)
            // Hum null bhej rahe hain taaki ye sirf metadata laaye, turant bajaye nahi
            fetchMusicMeta(null, cleanName).then(metaData => {
                let song = playlist.find(s => s.driveId === file.id);
                if(song) {
                    // iTunes se mila hua perfect thappa
                    song.name = metaData.title;
                    song.artist = metaData.artist;
                    song.img = metaData.artwork || defaultImg; 
                    delete song.isGhost;
                    
                    savePlaylistToDisk();
                    renderPlaylist();
                }
            });
            
            //  API THROTTLING: iTunes ko 1.2s ka saans lene do taaki woh block na kare
            await new Promise(r => setTimeout(r, 1200)); 
        }

    } catch (err) {
        console.error("Folder Scan Error:", err);
        showTempMessage("Drive Scan Failed");
    }
}



/* =================  1. UPDATED: LOAD AND PLAY DRIVE SONG (The Heart) ================= */
async function loadAndPlayDriveSong(id, info) {
    const audio = document.getElementById('main-audio');
    
    // 1. UI RESET & UPDATE (Lyrics + Metadata)
    document.getElementById('player-title').innerText = info.title;
    document.getElementById('player-artist').innerText = info.artist;
    document.getElementById('song-image').src = info.artwork || defaultImg;
    
    document.getElementById('mini-title').innerText = info.title;
    document.getElementById('mini-artist').innerText = info.artist;
    document.getElementById('mini-img').src = info.artwork || defaultImg;

    // Trigger Adaptive Color & Lyrics for the NEW song
    updatePlayerAdaptiveColor(info.artwork || defaultImg);
    if (typeof fetchSyncedLyrics === "function") fetchSyncedLyrics(info.artist, info.title);
    updatePlayingUI();

    try {
        const response = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, {
            headers: { 'Authorization': `Bearer ${accessToken}` }
        });

        if (!response.ok) throw new Error("Drive access denied");

        const blob = await response.blob();
        audio.src = URL.createObjectURL(blob);
        audio.play();
        updatePlayIcons(true);

        // 2. PRE-FETCH NEXT SUGGESTION (AI stays active)
        console.log(" AI is analyzing your next vibe...");
        const nextSmartMeta = await getNextNatureSong(info.title);

        // 3. AUTO-NEXT & MANUAL NEXT BINDING
        // Jab gana khatam ho ya hum manually NEXT dabayein
        audio.onended = () => playNextSmart(nextSmartMeta);
        
        // Manual Next Button Override
        const nextBtn = document.getElementById('next-btn'); // Make sure your HTML has this ID
        if(nextBtn) {
            nextBtn.onclick = () => playNextSmart(nextSmartMeta);
        }

    } catch (error) {
        console.error("Playback Error:", error);
    }
}

/* =================  2. SMART HELPER: PLAY NEXT AI SONG ================= */
async function playNextSmart(nextSmartMeta) { /* MINI NEXT NO MAXIMIZE GUARD: drive/smart advance */
    return __amAdvanceNoMaximize(() => __playNextSmartInner(nextSmartMeta));
}
async function __playNextSmartInner(nextSmartMeta) {
    console.log(" Picking AI Suggested track...");
    
    // Alag se fetch karne ke bajaye humara Master Engine use karo 4-word accuracy ke liye
    const nextInfo = await fetchMusicMeta(null, nextSmartMeta.name);
    
    // Agar iTunes fail ho jaye toh AI ka default data use karo
    if (!nextInfo.artwork) nextInfo.artwork = defaultImg;
    
    loadAndPlayDriveSong(nextSmartMeta.id, nextInfo);
}

/* ============================================================
    MASTER METADATA ENGINE (STRICT 4-WORD DEEP SCAN)
   ============================================================ */

/* ============================================================
    MASTER METADATA ENGINE (INDIA STORE + SMART RETRY SCAN)
   ============================================================ */

async function fetchMusicMeta(id, query) {
    try {
        // 1. ADVANCED CLEANER
        let baseClean = query
            .replace(/(_[a-z0-9]{5,8})$/i, '')
            .replace(/_/g, ' ')
            .replace(/[()\[\]\-:_]/g, ' ')
            .replace(/\b(320kbps|128kbps|mp3|kbps|download|full|video|audio|official|song|haryanvi|punjabi|new|latest|2024|2025|2026)\b/gi, '')
            .replace(/\s+/g, ' ')
            .trim();

        let wordsArray = baseClean.split(/\s+/).filter(w => w.length > 0);

        // 2. DO SMART QUERIES BANAO (Pehle 4 words, fail ho toh pehle 2-3 words)
        const queriesToTry = [wordsArray.slice(0, 4).join(' ')];
        if (wordsArray.length > 2) {
            const shorter = wordsArray.slice(0, 2).join(' ');
            if (!queriesToTry.includes(shorter)) queriesToTry.push(shorter);
        }

        let songInfo = {
            title: baseClean || query,
            artist: "Cloud Source",
            artwork: defaultImg
        };

        // 3. APPLE MUSIC INDIA STORE SEARCH (&country=in)
        for (const q of queriesToTry) {
            if (!q) continue;
            console.log("🔍 Apple Music India Scan:", q);

            const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&country=in&entity=song&limit=3`);
            const data = await res.json();

            if (data.results && data.results.length > 0) {
                // Best match chuno jiska trackName query se match kare
                const firstWord = wordsArray[0]?.toLowerCase() || '';
                const track = data.results.find(t => t.trackName.toLowerCase().includes(firstWord)) || data.results[0];

                songInfo = {
                    title: track.trackName,
                    artist: track.artistName,
                    artwork: track.artworkUrl100.replace('100x100bb.jpg', '1000x1000bb.jpg')
                };
                break; // Match milte hi loop rok do
            }
        }

        // 4. SMART ACTION: Play vs Sync
        if (id) {
            loadAndPlayDriveSong(id, songInfo);
        } else {
            return songInfo;
        }

    } catch (error) {
        console.error("Master Meta Error:", error);
        if (id) loadAndPlayDriveSong(id, { title: query, artist: "Cloud Source", artwork: defaultImg });
        return { title: query, artist: "Cloud Source", artwork: defaultImg };
    }
}




// Memory save function
function saveToPermanentLibrary(id, info) {
    amClearTombstoneForSong({ driveId: id }); /* NONCLOUD: explicit Drive save */
    let savedSongs = JSON.parse(localStorage.getItem('my_drive_songs')) || [];
    if (!savedSongs.some(s => s.id === id)) {
        savedSongs.push({
            id: id,
            title: info.title,
            artist: info.artist,
            image: info.artwork,
            isDrive: true
        });
        localStorage.setItem('my_drive_songs', JSON.stringify(savedSongs));
    }
}


/* ============================================================
   --- APP INITIALIZATION & VARIABLES ---
   ============================================================ */
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').then(() => console.log("SW Active"));
    });
}

// Variables sirf EK baar declare honge pure code mein
const audio = document.getElementById('main-audio');
/* MINI ALWAYS (Vijay 2026-12-31): mini player humesha rahega —
   first open par khali hi sahi, par dikhega. Purana MINI ONLY AFTER
   PLAY lock hata diya. Gaana na ho to empty state (Not Playing),
   controls band; gaana bajte hi normal mini. Search: MINI ALWAYS */
window.__amMiniUnlocked = true;
window.__amMiniHasSong = false;
window.__amShowEmptyMini = function () {
    const mini = document.getElementById('mini-player');
    if (!mini) return;
    if (!window.__amMiniHasSong) {
        const t = document.getElementById('mini-title');
        const a = document.getElementById('mini-artist');
        const img = document.getElementById('mini-img');
        if (t && (!t.textContent.trim() || t.textContent.trim() === 'Title')) t.textContent = 'Not Playing';
        if (a && (!a.textContent.trim() || a.textContent.trim() === 'Artist')) a.textContent = 'Tap a song to play';
        /* MINI EMPTY GREY BLANK (Vijay 2026-12-31): default photo
           bilkul nahi — src hatao, sirf blank grey dabba rahega */
        if (img) { img.removeAttribute('src'); img.style.background = '#48484a'; }
        mini.querySelectorAll('.mini-right i').forEach((i) => { i.style.opacity = '0.35'; });
    }
    const pScreen = document.getElementById('player-screen');
    const playerOpen = pScreen && pScreen.style.display !== 'none' && !pScreen.classList.contains('minimized');
    mini.style.display = 'flex';
    mini.style.opacity = '1';
    if (!playerOpen) mini.classList.remove('hidden');
};
/* MINI CONTROLS HIT AREA (Vijay: next tap kabhi maximize, kabhi
   kuchh nahi): control ke aas-paas ka tap mini body par pad kar
   explicit maximize kar raha tha, aur chhota icon precise tap
   miss karta tha. Ab har control 44x44 button hai aur uske
   pointer/touch/click saare events yahin rukte hain — body tap
   tak kuchh nahi jata. Action sirf click par chalta hai
   (touchend par preventDefault nahi, warna click hi marr jata);
   baaki events sirf guard + timestamp hain, duplicate action nahi. */
window.__amMiniControlGuard = function (e) {
    if (!e) return;
    e.stopPropagation();
    if (e.stopImmediatePropagation && e.type !== 'click') e.stopImmediatePropagation();
    window.__amLastMiniControlAt = Date.now();
};
window.__amMiniControl = function (e, action) {
    if (e) { e.stopPropagation(); if (e.preventDefault) e.preventDefault(); }
    window.__amLastMiniControlAt = Date.now(); /* SONG CHANGE NO MAXIMIZE: bubbled/duplicate body tap ignore */
    if (!window.__amMiniHasSong) return; /* khali mini: controls band */
    /* SOUND GLITCH FIX: ye tap document tak jata hi nahi (guard
       stopPropagation), isliye Sound Engine ka document-click resume
       kabhi chalta hi nahi tha — iOS par AudioContext suspended reh
       jata, agla gaana time chalta par awaaz nahi aati thi. Gesture
       ke andar hi context resume karo, action se pehle. */
    if (window.__amSound && window.__amSound.ensureAudible) window.__amSound.ensureAudible();
    if (action === 'prev' && typeof prevSong === 'function') prevSong();
    else if (action === 'next' && typeof nextSong === 'function') nextSong();
    else if (action === 'toggle' && typeof togglePlay === 'function') togglePlay();
    window.__amLastMiniControlAt = Date.now(); /* async advance ke baad bhi guard fresh */
};
window.__amBindMiniControlGuards = function () {
    const right = document.querySelector('#mini-player .mini-right');
    if (!right || right.dataset.amGuardBound) return;
    right.dataset.amGuardBound = '1';
    /* Buttons + unke beech ki gap — poora controls region guard.
       Bubble phase: button ka apna onclick chalega, par event
       mini body (ancestor) tak kabhi nahi jayega. */
    ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'touchcancel', 'click'].forEach((evt) => {
        right.addEventListener(evt, window.__amMiniControlGuard, { passive: true });
    });
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', window.__amBindMiniControlGuards);
else window.__amBindMiniControlGuards();
window.__amUnlockMiniPlayer = function (forceShow) {
    window.__amMiniUnlocked = true;
    window.__amMiniHasSong = true;
    const _miniCtl = document.getElementById('mini-player');
    if (_miniCtl) _miniCtl.querySelectorAll('.mini-right i').forEach((i) => { i.style.opacity = ''; });
    const mini = document.getElementById('mini-player');
    if (!mini) return;
    const pScreen = document.getElementById('player-screen');
    const minimized = !pScreen || pScreen.style.display === 'none' || pScreen.classList.contains('minimized');
    /* Inline display:none (index/init) hamesha saaf karo — warna
       lock hatne ke baad bhi mini gayab rehta tha. Full player khula
       ho to 'hidden' transform use screen se bahar rakhta hai. */
    mini.style.display = 'flex';
    mini.style.opacity = '1';
    if (minimized || forceShow) mini.classList.remove('hidden');
    else mini.classList.add('hidden');
};
if (audio) {
    ['play', 'playing'].forEach((evt) =>
        audio.addEventListener(evt, () => window.__amUnlockMiniPlayer()));
    /* canplay sirf asal playback me — fresh restore/preload par
       audio paused hota hai, tab mini locked hi rahega. */
    audio.addEventListener('canplay', () => {
        if (!audio.paused) window.__amUnlockMiniPlayer();
    });
    audio.addEventListener('timeupdate', () => {
        if (!window.__amMiniUnlocked && !audio.paused && audio.currentTime > 0) {
            window.__amUnlockMiniPlayer();
        }
    });
}
/* Capture-phase safety net: main-audio ka play event kahin se bhi
   aaye (artist iframe bridge, queue advance), unlock miss na ho. */
document.addEventListener('play', (e) => {
    if (e.target && e.target.id === 'main-audio') window.__amUnlockMiniPlayer();
}, true);
window.__amShowEmptyMini();
const playerScreen = document.getElementById('player-screen');
const mainImg = document.getElementById('song-image'); 
const defaultImg = "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?q=80&w=300";


// Load saved playlist OR fallback to default
const savedPlaylist = JSON.parse(localStorage.getItem('appPlaylist'));
let playlist = savedPlaylist && savedPlaylist.length ? savedPlaylist : [];

function savePlaylistToDisk() { localStorage.setItem('appPlaylist', JSON.stringify(playlist)); }

let userLibrary = JSON.parse(localStorage.getItem('userLibrary')) || {
    songs: [],
    favourites: [],
    playlists: {},
    playlistThumbs: {},
    downloaded: []   // ✅ STEP 1 added
};
function saveLibraryToDisk() {
    /* CLOUDFLARE LIBRARY SYNC: library me kuchh bhi badle — song,
       playlist, playlist-song, favourite, downloaded, recent, cover,
       removal — yahi ek raasta hai, sab Cloudflare jayega */
    userLibrary.syncUpdatedAt = Date.now();
    try { if (typeof amBuildSongCatalog === 'function') amBuildSongCatalog(); } catch (e) {}
    try { amTrackRemovals(JSON.parse(localStorage.getItem('userLibrary') || 'null')); } catch (e) {}
    localStorage.setItem('userLibrary', JSON.stringify(userLibrary));
    if (typeof pushToCloudVault === 'function') {
        pushToCloudVault(true);
    }
}



/* Ek baar ki safai: JS me pade extra default gaane (First Kiss waghera, bina URL wale)
   library se hata do — jo gaane Vijay ne khud add kiye (URL/Drive/local wale) woh rahenge. */
(function cleanupExtraDefaultSongs() {
    const extraNames = new Set(["First Kiss", "Tere Bina", "Sarpanch", "Circle", "Big Things", "Lut Le Gaya", "Hopeless", "Ez-Ez", "Cheri Cheri Ladies", "College ki ladkiyon", "Aakh Ye Taalibaani", "Financer", "Kufar", "Afghan Jalebi", "APSARA", "Shkini", "Shararat", "Sira", "Qatal", "Suit suit", "Lahore", "Azul", "Brother Louie", "Kaho na kaho"]);
    const isExtra = (song) => song && !song.url && !song.driveId && !song.localId && !song.isLocal && extraNames.has(song.name);
    if (!playlist.some(isExtra)) return;
    const oldToNew = new Map();
    const cleaned = [];
    playlist.forEach((song, i) => { if (!isExtra(song)) { oldToNew.set(i, cleaned.length); cleaned.push(song); } });
    playlist = cleaned;
    const cleanList = (list) => Array.isArray(list) ? list
        .filter(item => typeof item === 'number' ? oldToNew.has(item) : !extraNames.has(item))
        .map(item => typeof item === 'number' ? oldToNew.get(item) : item) : list;
    userLibrary.songs = cleanList(userLibrary.songs);
    userLibrary.favourites = cleanList(userLibrary.favourites);
    if (userLibrary.playlists) Object.keys(userLibrary.playlists).forEach(k => { userLibrary.playlists[k] = cleanList(userLibrary.playlists[k]); });
    if (Array.isArray(userLibrary.downloaded)) {
        userLibrary.downloaded = userLibrary.downloaded.filter(i => oldToNew.has(i)).map(i => oldToNew.get(i));
    }
    savePlaylistToDisk();
    localStorage.setItem('userLibrary', JSON.stringify(userLibrary));
})();

/* NONCLOUD CLEANUP migration (one-time, Vijay 2026-12-30 'uda de'):
   Cloudinary gaane (isCloudinary/cloudId/res.cloudinary.com URL) rakho,
   baaki global playlist + userLibrary.songs/favourites/downloaded +
   user playlists + recentlyAdded se hatao. Pehle backup, phir removal,
   numeric index remap, tombstone taaki vault/Drive sync wapas na laaye,
   aur vault force-overwrite. Future explicit add tombstone clear karta
   hai (amClearTombstoneForSong), isliye naya JioSaavn add chalega. */
(function amNonCloudCleanupMigration() {
    try {
        if (localStorage.getItem(AM_NONCLOUD_FLAG_KEY)) return;
        const kept = []; const removed = []; const oldToNew = new Map();
        (playlist || []).forEach((song, i) => {
            if (song && amIsCloudinarySong(song)) { oldToNew.set(i, kept.length); kept.push(song); }
            else if (song) removed.push(song);
        });
        const tomb = amLoadTombstones();
        removed.forEach(song => amTombstoneKeysForSong(song).forEach(k => tomb.add(k)));
        const keptKeys = new Set();
        kept.forEach(song => amTombstoneKeysForSong(song).forEach(k => keptKeys.add(k)));
        let removedLibraryEntries = 0;
        const cleanEntries = (list) => {
            if (!Array.isArray(list)) return list;
            const out = []; const seen = new Set();
            list.forEach(entry => {
                let val = null;
                if (typeof entry === 'number') {
                    if (oldToNew.has(entry)) val = oldToNew.get(entry);
                } else if (typeof entry === 'string') {
                    if (amEntryIsCloudinary(entry) || keptKeys.has(entry)) val = entry;
                    else tomb.add(entry);
                }
                if (val === null) { removedLibraryEntries++; return; }
                const k = typeof val + ':' + val;
                if (!seen.has(k)) { seen.add(k); out.push(val); }
            });
            return out;
        };
        const cleanDownloaded = (list) => {
            if (!Array.isArray(list)) return list;
            const out = [];
            list.forEach(entry => {
                let idx = null;
                if (typeof entry === 'number' && oldToNew.has(entry)) idx = oldToNew.get(entry);
                else if (typeof entry === 'string') {
                    const found = kept.findIndex(s => amSongKeyOf(s) === entry || s.url === entry);
                    if (found !== -1) idx = found; else tomb.add(entry);
                }
                if (idx === null) { removedLibraryEntries++; return; }
                if (!out.includes(idx)) out.push(idx);
            });
            return out;
        };
        const newLibrary = { ...userLibrary };
        newLibrary.songs = cleanEntries(userLibrary.songs);
        newLibrary.favourites = cleanEntries(userLibrary.favourites);
        newLibrary.playlists = {};
        Object.keys(userLibrary.playlists || {}).forEach(name => {
            newLibrary.playlists[name] = cleanEntries(userLibrary.playlists[name]);
        });
        newLibrary.downloaded = cleanDownloaded(userLibrary.downloaded);
        newLibrary.recentlyAdded = (Array.isArray(userLibrary.recentlyAdded) ? userLibrary.recentlyAdded : [])
            .filter(e => e && !amEntryIsTombstoned(e, tomb) &&
                (amEntryIsCloudinary(e.url || e.key || '') || keptKeys.has(e.key)));
        removedLibraryEntries += (Array.isArray(userLibrary.recentlyAdded) ? userLibrary.recentlyAdded.length : 0)
            - newLibrary.recentlyAdded.length;
        let driveBefore = [];
        try { driveBefore = JSON.parse(localStorage.getItem('my_drive_songs') || '[]') || []; } catch (e) {}
        driveBefore.forEach(s => { if (s && s.id) tomb.add(`drive:${s.id}`); });
        let recentPlayedBefore = [];
        try { recentPlayedBefore = JSON.parse(localStorage.getItem('recentlyPlayed') || '[]') || []; } catch (e) {}
        const recentPlayedAfter = recentPlayedBefore
            .filter(i => typeof i === 'number' && oldToNew.has(i)).map(i => oldToNew.get(i));
        const doneAt = Date.now();
        newLibrary.tombstones = [...tomb];
        newLibrary.cleanupDoneAt = doneAt;
        /* Backup pehle — fail ho to migration ruk jayegi, kuch nahi udega */
        localStorage.setItem(AM_NONCLOUD_BACKUP_KEY, JSON.stringify({
            at: doneAt, keptCount: kept.length, removedCount: removed.length,
            removedLibraryEntries, removedSongs: removed,
            userLibraryBefore: userLibrary, myDriveSongsBefore: driveBefore,
            recentlyPlayedBefore: recentPlayedBefore
        }));
        playlist = kept;
        userLibrary = newLibrary;
        savePlaylistToDisk();
        localStorage.setItem('userLibrary', JSON.stringify(userLibrary));
        localStorage.setItem('my_drive_songs', JSON.stringify([]));
        localStorage.setItem('recentlyPlayed', JSON.stringify(recentPlayedAfter));
        amSaveTombstones(tomb);
        localStorage.setItem(AM_NONCLOUD_FLAG_KEY, JSON.stringify({
            doneAt, kept: kept.length, removed: removed.length, removedLibraryEntries
        }));
        console.log(`🧹 NONCLOUD CLEANUP: kept ${kept.length} Cloudinary, removed ${removed.length} songs, ${removedLibraryEntries} library entries`);
        if (typeof pushToCloudVault === 'function') pushToCloudVault(true, true);
    } catch (e) {
        console.warn('NONCLOUD CLEANUP skipped (backup/migration error):', e);
    }
})();

/* BLOCKED CLOUD SONG removal (Vijay 2026-12-30): Cloudinary wala
   'Jhalak Dikh La Ja Remix' playlist/library/playlists/favourites/
   downloaded/recently se hatao, index remap, backup entry rakho.
   Idempotent hai — gaana mile tabhi chalega. JioSaavn same-name
   gaana isse bilkul nahi udega. Search: BLOCKED CLOUD SONG */
(function amRemoveBlockedCloudSongs() {
    try {
        const removedIdx = new Set();
        (playlist || []).forEach((song, i) => {
            if (amIsBlockedCloudSong(song)) removedIdx.add(i);
        });
        const libHasBlocked = ['songs', 'favourites'].some(k =>
            (userLibrary[k] || []).some(e => amEntryIsBlockedCloud(e))) ||
            Object.values(userLibrary.playlists || {}).some(list =>
                (list || []).some(e => amEntryIsBlockedCloud(e))) ||
            (userLibrary.recentlyAdded || []).some(e => amEntryIsBlockedCloud(e));
        if (!removedIdx.size && !libHasBlocked) {
            amSaveBlockedCloud(amLoadBlockedCloud());
            return;
        }
        const kept = []; const removed = []; const oldToNew = new Map();
        (playlist || []).forEach((song, i) => {
            if (removedIdx.has(i)) removed.push(song);
            else { oldToNew.set(i, kept.length); kept.push(song); }
        });
        removed.forEach(song => amRecordBlockedCloudSong(song));
        const tomb = amLoadTombstones();
        removed.forEach(song => amTombstoneKeysForSong(song).forEach(k => tomb.add(k)));
        let removedEntries = 0;
        const cleanEntries = (list) => {
            if (!Array.isArray(list)) return list;
            const out = []; const seen = new Set();
            list.forEach(entry => {
                let val = null;
                if (typeof entry === 'number') {
                    if (oldToNew.has(entry)) val = oldToNew.get(entry);
                } else if (!amEntryIsBlockedCloud(entry)) val = entry;
                if (val === null) { removedEntries++; return; }
                const k = typeof val + ':' + val;
                if (!seen.has(k)) { seen.add(k); out.push(val); }
            });
            return out;
        };
        const newLibrary = { ...userLibrary };
        newLibrary.songs = cleanEntries(userLibrary.songs);
        newLibrary.favourites = cleanEntries(userLibrary.favourites);
        newLibrary.playlists = {};
        Object.keys(userLibrary.playlists || {}).forEach(name => {
            newLibrary.playlists[name] = cleanEntries(userLibrary.playlists[name]);
        });
        newLibrary.downloaded = (Array.isArray(userLibrary.downloaded) ? userLibrary.downloaded : [])
            .filter(i => typeof i === 'number' ? oldToNew.has(i) : !amEntryIsBlockedCloud(i))
            .map(i => typeof i === 'number' ? oldToNew.get(i) : i);
        newLibrary.recentlyAdded = (Array.isArray(userLibrary.recentlyAdded) ? userLibrary.recentlyAdded : [])
            .filter(e => e && !amEntryIsBlockedCloud(e));
        let recentPlayedBefore = [];
        try { recentPlayedBefore = JSON.parse(localStorage.getItem('recentlyPlayed') || '[]') || []; } catch (e) {}
        const recentPlayedAfter = recentPlayedBefore
            .filter(i => typeof i === 'number' && oldToNew.has(i)).map(i => oldToNew.get(i));
        const searchHistBefore = (typeof recentSearchedSongs !== 'undefined' && Array.isArray(recentSearchedSongs))
            ? recentSearchedSongs : [];
        const searchHistAfter = searchHistBefore.filter(e => !amEntryIsBlockedCloud(e));
        newLibrary.tombstones = [...tomb];
        /* Backup pehle — fail ho to kuch nahi udega */
        let backupBefore = [];
        try { backupBefore = JSON.parse(localStorage.getItem(AM_BLOCKED_CLOUD_BACKUP_KEY) || '[]') || []; } catch (e) {}
        localStorage.setItem(AM_BLOCKED_CLOUD_BACKUP_KEY, JSON.stringify([
            ...backupBefore,
            { at: Date.now(), removedSongs: removed, removedEntries,
              userLibraryBefore: userLibrary, recentlyPlayedBefore: recentPlayedBefore }
        ]));
        playlist = kept;
        userLibrary = newLibrary;
        amSaveBlockedCloud(amLoadBlockedCloud());
        amSaveTombstones(tomb);
        savePlaylistToDisk();
        localStorage.setItem('userLibrary', JSON.stringify(userLibrary));
        localStorage.setItem('recentlyPlayed', JSON.stringify(recentPlayedAfter));
        if (typeof recentSearchedSongs !== 'undefined') {
            recentSearchedSongs = searchHistAfter;
            localStorage.setItem('am_recent_searched_songs_v1', JSON.stringify(recentSearchedSongs));
        }
        console.log(`🚫 BLOCKED CLOUD SONG: removed ${removed.length} Cloudinary song(s), ${removedEntries} library entries, ${kept.length} songs left`);
        if (typeof pushToCloudVault === 'function') pushToCloudVault(true, true);
    } catch (e) {
        console.warn('BLOCKED CLOUD SONG removal skipped (backup/migration error):', e);
    }
})();

let currentIndex = 0;
let startY = 0;
let isDragging = false;
let searchOpen = false;
let selectedMenuIndex = null;

/* ================= FEATURE: ADAPTIVE COLOR (PLAYER) ================= */
function updatePlayerAdaptiveColor(imgSrc) {
    const img = new Image();
    img.crossOrigin = "Anonymous";
    img.src = imgSrc;
    img.onload = function() {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        canvas.width = 1; canvas.height = 1;
        ctx.drawImage(img, 0, 0, 1, 1);
        const d = ctx.getImageData(0,0,1,1).data;
        const rgb = `rgb(${d[0]},${d[1]},${d[2]})`;
        document.documentElement.style.setProperty('--bg-color', rgb);
        const pScreen = document.getElementById('player-screen');
        if(pScreen) pScreen.style.background = `linear-gradient(to bottom, ${rgb} 0%, #121212 100%)`;
    };
}

/* ================= FEATURE: GALLERY COVER CHANGE ================= */
const coverUpload = document.getElementById('cover-upload');
if(coverUpload) {
    coverUpload.addEventListener('change', function(e) {
        const file = e.target.files[0];
        if (file && mainImg) {
            const r = new FileReader();
            r.onload = (ev) => {
                mainImg.src = ev.target.result;
                const miniImg = document.getElementById('mini-img');
                if(miniImg) miniImg.src = ev.target.result;
                playlist[currentIndex].img = ev.target.result;
                savePlaylistToDisk();
                renderPlaylist();
            };
            r.readAsDataURL(file);
        }
    });
}

/* ================= GESTURE & MINIMIZE LOGIC ================= */
/* Smooth minimize: ek hi transition, touchcancel par bhi snap, aadha atka nahi rahega */
let __playerAnimTimer = null;
let __playerDragRaf = 0;
let __playerDragY = 0;
let __playerDragT = 0;
let __playerLastY = 0;
let __playerVelocity = 0;
const PLAYER_TRANSITION = 'transform 0.42s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.32s ease';

function __clearPlayerTimer() {
    if (__playerAnimTimer) { clearTimeout(__playerAnimTimer); __playerAnimTimer = null; }
}

if(playerScreen) {
    playerScreen.style.willChange = 'transform, opacity';

    playerScreen.addEventListener('touchstart', (e) => {
        if (playerScreen.classList.contains('minimized')) return;
        if (e.touches[0].clientY < window.innerHeight / 2) {
            __clearPlayerTimer();
            startY = e.touches[0].clientY;
            __playerLastY = startY;
            __playerDragT = performance.now();
            __playerVelocity = 0;
            isDragging = true;
            playerScreen.style.transition = 'none';
        }
    }, { passive: true });

    playerScreen.addEventListener('touchmove', (e) => {
        if (!isDragging) return;
        const y = e.touches[0].clientY;
        const now = performance.now();
        if (now > __playerDragT) __playerVelocity = (y - __playerLastY) / (now - __playerDragT);
        __playerLastY = y; __playerDragT = now;
        __playerDragY = Math.max(0, y - startY);
        if (__playerDragRaf) return;
        __playerDragRaf = requestAnimationFrame(() => {
            __playerDragRaf = 0;
            const diff = __playerDragY;
            const scaleValue = 1 - Math.min(diff / (window.innerHeight * 4), 0.08);
            const opacityValue = 1 - Math.min(diff / window.innerHeight, 0.6);
            playerScreen.style.transform = `translate3d(0, ${diff}px, 0) scale(${scaleValue})`;
            playerScreen.style.opacity = opacityValue;
        });
    }, { passive: true });

    const endPlayerDrag = (e) => {
        if (!isDragging) return;
        isDragging = false;
        if (__playerDragRaf) { cancelAnimationFrame(__playerDragRaf); __playerDragRaf = 0; }
        const endY = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientY : __playerLastY;
        const diff = endY - startY;
        // Halka sa neeche flick bhi minimize kare, warna wapas upar snap
        if (diff > 110 || (diff > 40 && __playerVelocity > 0.45)) minimizePlayer();
        else maximizePlayer(true); /* drag settle: jaan-boojh kar */
    };
    playerScreen.addEventListener('touchend', endPlayerDrag, { passive: true });
    playerScreen.addEventListener('touchcancel', endPlayerDrag, { passive: true });
}
/* ================= FIXED MINIMIZE/MAXIMIZE FUNCTIONS ================= */

function minimizePlayer() {
    if(!playerScreen) return;
    __clearPlayerTimer();
    playerScreen.classList.add('minimized');
    playerScreen.style.transition = PLAYER_TRANSITION;
    playerScreen.style.transform = 'translate3d(0, 100%, 0) scale(0.92)';
    playerScreen.style.opacity = '0';
    playerScreen.style.pointerEvents = 'none';

    /* MINI ONLY AFTER PLAY: collapse par bhi unlock check — full
       player me gaana baja tha (audio chal raha hai / time aage
       badha / pause icon dikh raha hai) to event miss hua ho tab
       bhi mini pakka aayega. Fresh bina-play collapse par locked
       hi rahega. */
    const __playBtn = document.getElementById('play-btn');
    const __hasPlayed = window.__amMiniUnlocked
        || (typeof audio !== 'undefined' && audio && (!audio.paused || audio.currentTime > 0))
        || (__playBtn && __playBtn.classList.contains('fa-pause'));
    if (__hasPlayed && window.__amUnlockMiniPlayer) window.__amUnlockMiniPlayer(true);
    const mini = document.getElementById('mini-player');
    if(mini) { /* MINI ALWAYS: khali ho tab bhi mini dikhega */
        mini.classList.remove('hidden');
        mini.style.display = 'flex';
        mini.style.opacity = '1';
    }
    // Animation khatm hone par hide — beech me maximize ho to timer cancel ho jata hai
    __playerAnimTimer = setTimeout(() => {
        __playerAnimTimer = null;
        if(playerScreen.classList.contains('minimized')) playerScreen.style.display = 'none';
    }, 440);
    if (typeof syncLandscapeQueue === 'function') syncLandscapeQueue();
}

/* NO MAXIMIZE ANYWHERE ON SONG CHANGE (Vijay 2026-12-31):
   Pure player me kahin se bhi gaana badle/tap ho — Home, Search,
   playlist Play/Shuffle/track, Library, queue drawer, artist,
   next/prev/auto-next — gaana sirf mini me chalega, maximize
   NAHI khulega. Band player SIRF mini body tap
   (maximizePlayer('mini-body')) se khulega; drag-settle sirf
   pehle se khule player ko settle karega. Full player pehle se
   khula ho to song change par khula hi rahega. */
var __amSuppressMaximizeDepth = 0;
var __amSuppressMaximizeUntil = 0;
function __amIsAdvanceSuppressing() {
    return __amSuppressMaximizeDepth > 0 || Date.now() < __amSuppressMaximizeUntil;
}
function __amBeginNoMaximize() {
    __amSuppressMaximizeDepth++;
    __amSuppressMaximizeUntil = Date.now() + 4000 /* MINI CONTROLS HIT AREA: async advance/deferred stray ke liye lamba grace */;
}
function __amEndNoMaximize() {
    __amSuppressMaximizeDepth = Math.max(0, __amSuppressMaximizeDepth - 1);
    __amSuppressMaximizeUntil = Date.now() + 4000 /* MINI CONTROLS HIT AREA: async advance/deferred stray ke liye lamba grace */; /* deferred song-load grace */
}
async function __amAdvanceNoMaximize(fn) {
    __amBeginNoMaximize();
    try { return await fn(); } finally { __amEndNoMaximize(); }
}
/* Mini body tap = maximize, lekin controls (play/pause/next/prev) par
   tap bubble/duplicate hokar yahan aaye to bhi maximize NAHI hoga. */
function amMiniBodyTap(e) {
    if (e && e.target && e.target.closest && e.target.closest('.mini-right, .am-mini-ctl')) return;
    /* MINI CONTROLS HIT AREA: controls ke aas-paas (expanded rect)
       ya mini ke right hisse par pada tap body tap NAHI hai —
       next dabane ki koshish me maximize nahi hoga. */
    const mini = document.getElementById('mini-player');
    const right = mini && mini.querySelector('.mini-right');
    const pt = e && (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0] : e);
    /* COLLAPSED MINI MAXIMIZE FIX (Vijay 2026-12-31): between/collapsed
       mini sirf ~268px chaura hai — purana right-170px zone + 22px pad
       uske center/title tak ko block kar deta tha, isliye tap par
       maximize nahi hota tha (play/pause chalta tha). Collapsed me
       sirf asal controls rect guard hai; left/meta/title tap hamesha
       maximize. Full-width mini par purana safety zone barkarar. */
    const __onMiniLeft = !!(e && e.target && e.target.closest && e.target.closest('.mini-left, .mini-meta, #mini-img, #mini-title, #mini-artist'));
    if (!__onMiniLeft && mini && right && pt && typeof pt.clientX === 'number') {
        const mr = mini.getBoundingClientRect();
        const rr = right.getBoundingClientRect();
        const __collapsed = mini.classList.contains('am-mini-collapsed') || mr.width < 340;
        const pad = __collapsed ? 4 : 22;
        if (pt.clientX >= rr.left - pad && pt.clientX <= mr.right + pad
            && pt.clientY >= mr.top - pad && pt.clientY <= mr.bottom + pad) return;
        if (!__collapsed && pt.clientX >= mr.right - 170) return; /* right-side safety zone, sirf full-width */
    }
    /* Duplicate/bubbled control tap turant aata hai; 2500ms guard asal
       body tap ko bhi rok deta tha (play dabakar turant maximize try).
       Controls ka event body tak jata hi nahi, isliye 700ms kaafi hai. */
    if (!__onMiniLeft && Date.now() - (window.__amLastMiniControlAt || 0) < 700) return;
    if (!window.__amMiniHasSong) return; /* MINI ALWAYS: khali mini tap par player nahi khulega */
    maximizePlayer('mini-body');
}

function maximizePlayer(mode) {
    const __miniBodyTap = mode === 'mini-body';
    const __playerAlreadyOpen = playerScreen && playerScreen.style.display !== 'none'
        && getComputedStyle(playerScreen).display !== 'none'
        && !playerScreen.classList.contains('minimized');
    /* NO MAXIMIZE ANYWHERE: band player sirf mini body tap kholega.
       Song tap/change ka koi bhi caller ('explicit', explicitTap,
       default, stray/deferred) band player kabhi nahi kholega.
       Legacy true = drag-settle, sirf pehle se khule player par. */
    if (!__playerAlreadyOpen && !__miniBodyTap) return;
    if (__playerAlreadyOpen && mode !== true && !__miniBodyTap) return;
    if(!playerScreen) return;
    __clearPlayerTimer();
    const wasHidden = playerScreen.style.display === 'none';
    playerScreen.style.display = 'flex';
    playerScreen.classList.remove('minimized');
    playerScreen.style.pointerEvents = 'auto';
    const mini = document.getElementById('mini-player');
    if(mini) mini.classList.add('hidden');

    const settle = () => {
        playerScreen.style.transition = PLAYER_TRANSITION;
        playerScreen.style.transform = 'translate3d(0, 0, 0) scale(1)';
        playerScreen.style.opacity = '1';
    };
    if (wasHidden) {
        // Band player ko neeche se smooth upar lao
        playerScreen.style.transition = 'none';
        playerScreen.style.transform = 'translate3d(0, 100%, 0) scale(0.92)';
        playerScreen.style.opacity = '0';
        requestAnimationFrame(() => requestAnimationFrame(settle));
    } else {
        settle();
    }

    if (typeof applyPlayerMarquee === 'function') setTimeout(applyPlayerMarquee, 150);
    if (typeof syncLandscapeQueue === 'function') setTimeout(syncLandscapeQueue, 60);
}


/* =================  BACKGROUND PRE-BUFFER ENGINE ================= */
let preBufferAudio = new Audio();
preBufferAudio.preload = 'auto';
preBufferAudio.volume = 0;
let lastPreBufferedUrl = '';

function resolveWebAudioUrl(song) {
    if (!song || !song.url || song.isDrive || song.isLocal) return null;
    if (song.url.startsWith('http') || song.url.startsWith('music/')) {
        return song.url;
    }
    try {
        let base64String = song.url.trim();
        while (base64String.length % 4 !== 0) { base64String += '='; }
        return atob(base64String);
    } catch (e) {
        return null;
    }
}

function getPredictedNextIndex() {
    if (!Array.isArray(playlist) || playlist.length <= 1) return -1;

    if (typeof playerQueueMode !== 'undefined' && playerQueueMode === 'playlist') {
        const plIndices = typeof getActivePlaylistIndices === 'function' ? getActivePlaylistIndices() : [];
        if (plIndices.length > 0 && !isPlaylistShuffled) {
            const pos = plIndices.indexOf(currentIndex);
            if (pos !== -1) return plIndices[(pos + 1) % plIndices.length];
        }
    }

    return (currentIndex + 1) % playlist.length;
}

function preBufferNextTrack() {
    try {
        let nextSongObj = null;

        // Smart Shuffle mode mein queue ka pehla gaana pre-buffer karo
        if (typeof playerQueueMode !== 'undefined' && playerQueueMode === 'smart' && Array.isArray(ytUpNextQueue) && ytUpNextQueue.length > 0) {
            nextSongObj = ytUpNextQueue[0].resolvedTrack || null;
        } else {
            const nextIdx = getPredictedNextIndex();
            if (nextIdx !== -1) nextSongObj = playlist[nextIdx];
        }

        if (!nextSongObj) return;

        // 1. Cover Art pre-load
        if (nextSongObj.img) {
            const imgPre = new Image();
            imgPre.src = nextSongObj.img;
        }

        // 2. Lyrics offline vault mein silent pre-fetch
        if (typeof fetchAndSaveLyricsOffline === 'function' && nextSongObj.name) {
            fetchAndSaveLyricsOffline(nextSongObj.artist, nextSongObj.name);
        }

        // 3. Audio stream pre-buffer (Safari/Chrome cache warm-up)
        const nextUrl = resolveWebAudioUrl(nextSongObj);
        if (nextUrl && nextUrl !== lastPreBufferedUrl) {
            lastPreBufferedUrl = nextUrl;
            preBufferAudio.src = nextUrl;
            preBufferAudio.load();
        }
    } catch (e) {
        // Silent fail taaki current playback par koi asar na pade
    }
}


/* =================  CORE PLAYER LOGIC (RELOAD & LAG FIX) ================= */
/* =================  CORE PLAYER LOGIC (RELOAD & NATURE ENGINE FIX) ================= */
//  Quick Smooth Fade-out Helper
function fadeOutAudio(durationMs = 180) {
    return new Promise((resolve) => {
        if (!audio || audio.paused || audio.volume <= 0) {
            resolve();
            return;
        }
        const startVolume = audio.volume;
        const stepTime = 20;
        const stepDec = startVolume / (durationMs / stepTime);

        const fadeTimer = setInterval(() => {
            if (audio.volume > stepDec) {
                audio.volume -= stepDec;
            } else {
                audio.volume = 0;
                audio.pause();
                clearInterval(fadeTimer);
                audio.volume = startVolume; // Volume reset for next song
                resolve();
            }
        }, stepTime);
    });
}


async function loadSong(index) {
    currentIndex = index;
    const s = playlist[index];
    if(!s || !audio) return;
SongMindEngine.ensureTag(s);

    // --- FAST SWITCH: Purana audio turant khatam ---
    audio.pause();
    /* SOUND 3RD SONG FIX: audio.src="" mat karo — iOS par ye
       AudioContext interrupt + error event deta tha, kuch gaano baad
       graph silent reh jata tha. Naya src seedha lagega. */
    if (window.__amSound && window.__amSound.ensureAudible) window.__amSound.ensureAudible();
    updatePlayIcons(false);

    // 1. UI Updates (Instant Response)
    document.getElementById('player-title').innerText = s.name;
    document.getElementById('player-artist').innerText = s.artist;
    document.getElementById('mini-title').innerText = s.name;
    document.getElementById('mini-artist').innerText = s.artist;
        if (typeof applyPlayerMarquee === 'function') setTimeout(applyPlayerMarquee, 120);

    //  Lyrics Reset & Trigger
    currentLyrics = []; 
    const scroller = document.getElementById('lyrics-scroller');
    if (scroller) scroller.innerHTML = ''; 
    
    if (typeof fetchSyncedLyrics === "function") {
        fetchSyncedLyrics(s.artist, s.name);
    }

    const finalImg = s.img || defaultImg;
    if(mainImg) mainImg.src = finalImg;
    const miniImg = document.getElementById('mini-img');
    if(miniImg) miniImg.src = finalImg;
    
    updatePlayerAdaptiveColor(finalImg);

    if (typeof updateYtCanvas === 'function') updateYtCanvas(s);

    updatePlayingUI();
     window.__tempPlayingSong = null;
    if (typeof updatePlayerPlusButton === 'function') updatePlayerPlusButton(s);

    updateMediaSession(s);

    const mini = document.getElementById('mini-player');
    window.__amMiniHasSong = true; /* MINI ALWAYS: ab khali nahi */
    if(mini) {
        const __pOpen = playerScreen && playerScreen.style.display !== 'none' && !playerScreen.classList.contains('minimized');
        mini.classList.toggle('hidden', !!__pOpen); /* SONG CHANGE NO MAXIMIZE: mini sirf band player par */
        mini.style.display = 'flex';
        mini.style.opacity = '1';
        mini.querySelectorAll('.mini-right i').forEach((i) => { i.style.opacity = ''; });
    }

    //  Instant Smart Queue Refresh (Drive, Local, Library & Cloudinary sabke liye)
    if (typeof playerQueueMode !== 'undefined' && playerQueueMode === 'smart') {
        const playedNorm = normalizeTrackTitleForHistory(s.name);
        if (playedNorm) ytSmartPlayedHistory.add(playedNorm);

        if (window.__playingFromSmartQueue) {
            window.__playingFromSmartQueue = false;
            window.__smartQueueLocked = true;

            if (ytUpNextQueue.length <= 5) {
                const lastInQueue = ytUpNextQueue[ytUpNextQueue.length - 1];
                const seedTrack = lastInQueue
                    ? { name: lastInQueue.title, artist: lastInQueue.artist || s.artist, saavnId: lastInQueue.resolvedTrack?.saavnId }
                    : s;
                fetchYouTubeBrainSuggestions(seedTrack, true);
            }
        } else {
            window.__smartQueueLocked = false;
            ytUpNextQueue = [];
            saveLockedSmartQueue();
            fetchYouTubeBrainSuggestions(s, false);
        }
        if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
    }

    // 2.  AUDIO LOADING LOGIC (Hybrid Switch)
    try {
        // --- GOOGLE DRIVE LOGIC (Handover to Nature Engine) ---
        if (s.isDrive && s.driveId) {
            console.log(" Drive song detected. Handing over to Nature Engine...");
            
            // Re-auth Check
            if (!accessToken) {
                console.warn("Token missing, calling handleAuthClick...");
                handleAuthClick();
                return;
            }

            const songInfo = {
                title: s.name,
                artist: s.artist,
                artwork: finalImg
            };

            // Nature Engine wala special function call karo
            loadAndPlayDriveSong(s.driveId, songInfo);
            return; // Yahan se exit, loadAndPlayDriveSong aage ka handle karega
        }

        // --- LOCAL STORAGE LOGIC (IndexedDB) ---
        if (s.isLocal && s.localId) {
            const transaction = musicDB.transaction(["localSongs"], "readonly");
            const store = transaction.objectStore("localSongs");
            const request = store.get(s.localId);

            request.onsuccess = () => {
                if (request.result) {
                    const fileBlob = request.result.data;
                    const decodedURL = URL.createObjectURL(fileBlob);
                    audio.src = decodedURL;
                    audio.load();
                    audio.play().then(() => updatePlayIcons(true));
                }
            };
            audio.onended = () => nextSong();
            return;
        }

        // --- NORMAL WEB SONGS (Cache-First Offline Support) ---
        let decodedURL;
        if (s.url.startsWith("http") || s.url.startsWith("music/")) {
            decodedURL = s.url;
        } else {
            let base64String = s.url.trim();
            while (base64String.length % 4 !== 0) { base64String += '='; }
            decodedURL = atob(base64String);
        }

        // Pehle offline cache check karo (agar download kiya hua hai)
        let cacheHit = null;
        try {
            const cache = await caches.open('apple-music-v2');
            cacheHit = await cache.match(decodedURL);
        } catch (e) { console.warn("Cache check fail:", e); }

        if (cacheHit) {
            const blob = await cacheHit.blob();
            audio.src = URL.createObjectURL(blob);
            console.log("Playing from Offline Cache:", s.name);
        } else {
            audio.src = decodedURL;
        }
        audio.load();
        audio.play().then(() => updatePlayIcons(true)).catch(() => updatePlayIcons(false));

        // Current song chalne ke 2 sec baad next song background mein pre-buffer karo
        setTimeout(() => {
            if (typeof preBufferNextTrack === 'function') preBufferNextTrack();
        }, 2000);

        // Next song sequence
        audio.onended = () => nextSong();


    } catch (e) {
        console.error("Playback Error:", e);
        updatePlayIcons(false);
    }
}

function togglePlay() {
    const plugin = typeof getNativeAudio === 'function' ? getNativeAudio() : null;
    if (plugin) {
        if (isNativePlaying) {
            plugin.pause();
            isNativePlaying = false;
            if (typeof updatePlayIcons === 'function') updatePlayIcons(false);
        } else {
            plugin.resume();
            isNativePlaying = true;
            if (typeof updatePlayIcons === 'function') updatePlayIcons(true);
        }
        return;
    }
    if (!audio) return;
    /* SOUND GLITCH FIX: gesture ke andar context resume, warna
       pause->play par silent/jhatka */
    if (window.__amSound && window.__amSound.ensureAudible) window.__amSound.ensureAudible();
    if (audio.paused) {
        audio.play();
        if (typeof updatePlayIcons === 'function') updatePlayIcons(true);
    } else {
        audio.pause();
        if (typeof updatePlayIcons === 'function') updatePlayIcons(false);
    }
}






function updatePlayIcons(isPlaying) {
    /* MINI ONLY AFTER PLAY: har play path (loadSong, search, queue,
       toggle, native) yahan true bhejta hai — 'playing' event late/
       miss ho tab bhi mini unlock ho jayega. Pause/restore par
       false aata hai, fresh mini locked hi rehta hai. */
    if (isPlaying && window.__amUnlockMiniPlayer) window.__amUnlockMiniPlayer();
    const iconClass = isPlaying ? 'fa-pause' : 'fa-play';
    const pBtn = document.getElementById('play-btn');
    const mBtn = document.getElementById('mini-play-btn');
    if(pBtn) pBtn.className = `fas ${iconClass}`; 
    if(mBtn) mBtn.className = `fas ${iconClass}`; 

    // Equalizer bars ko pause/play karo
    document.querySelectorAll('.playing-animation').forEach(anim => {
        if(isPlaying) anim.classList.remove('paused');
        else anim.classList.add('paused');
    });
}

function nextSong() { currentIndex = (currentIndex + 1) % playlist.length; loadSong(currentIndex); audio.play(); updatePlayIcons(true); }
function prevSong() { currentIndex = (currentIndex - 1 + playlist.length) % playlist.length; loadSong(currentIndex); audio.play(); updatePlayIcons(true); }

let isMultiSelectMode = false;
let selectedSongIndices = new Set();
let currentModalIndices = [];


/* ===== BROWSE DEMO LOOK (Gemini demo, Vijay 2026-12-31) =====
   Browse = hero banners + Top Charts India + Moods & Genres +
   Curated silk mixes. Sab real JioSaavn data (searchJioSaavnTracks),
   real covers. Song tap = mini me play, maximize kabhi nahi.
   Category/hero/mix tap = playlist-jaisi detail list (Play/Shuffle). */
const AM_BROWSE_CACHE_KEY='am_browse_demo_v5'; /* MANAGER 2027-01-01: v4 cache me Remix/Reprise variant ho sakte hain */
const AM_BROWSE_TTL_MS=6*60*60*1000;
/* BROWSE CURATED FILTER (Vijay 2026-12-31): 'kahi bhi search result na aaye'
   Playlist/mood khule to curated playlist lage, JioSaavn search results nahi.
   Isliye query mood-words ('late night vibes') nahi, ARTIST naam hain —
   har list kai artists ke top gaano ko interleave karke banti hai, aur
   title me mood/query shabd (Night Vibe, Night Ka Pyaar, Chill Mix...)
   wala gaana filter ho jata hai. */
const AM_BROWSE_DEFS={
  heroes:[
    {key:'punjabiHeat',kicker:'Featured Playlist',name:'Punjabi Heat',sub:'Apple Music Punjabi',cls:'t-heavy',desc:'Top Punjabi tracks right now.',queries:['Diljit Dosanjh','Karan Aujla','AP Dhillon','Shubh']},
    {key:'lateNight',kicker:'New Release',name:'Late Night Vibes',sub:'Spatial Audio',cls:'t-fav',desc:'Smooth, moody grooves for after-hours drives.',queries:['Arijit Singh','Atif Aslam','Armaan Malik','Darshan Raval']}
  ],
  charts:{key:'charts',name:'Top Charts',queries:['Arijit Singh','Diljit Dosanjh','Karan Aujla','Shreya Ghoshal','Badshah','Jubin Nautiyal']},
  moods:[
    {name:'Punjabi',cls:'m-punjabi',queries:['Diljit Dosanjh','Karan Aujla','AP Dhillon','Shubh','Guru Randhawa','Harrdy Sandhu']},
    {name:'Haryanvi',cls:'m-haryanvi',queries:['Masoom Sharma','Raj Mawar','Renuka Panwar','Ajay Hooda','Khasa Aala Chahar','Pranjal Dahiya']},
    {name:'Chill',cls:'m-chill',queries:['Anuv Jain','Prateek Kuhad','Armaan Malik','Darshan Raval','Arijit Singh','Jubin Nautiyal']},
    {name:'Party',cls:'m-party',queries:['Badshah','Yo Yo Honey Singh','Guru Randhawa','Neha Kakkar','Mika Singh','Harrdy Sandhu']},
    {name:'Workout',cls:'m-workout',queries:['Sidhu Moose Wala','Karan Aujla','Shubh','Divine','Raftaar','Badshah']},
    {name:'Bollywood',cls:'m-bollywood',queries:['Arijit Singh','Shreya Ghoshal','Jubin Nautiyal','Neha Kakkar','Atif Aslam','Sonu Nigam']}
  ],
  mixes:[
    {key:'chillMix',name:'Chill Mix',sub:'Relaxed late-night picks',cls:'t-chill',queries:['Anuv Jain','Armaan Malik','Darshan Raval','Prateek Kuhad']},
    {key:'newMix',name:'New Music Mix',sub:'Updated Fridays',cls:'t-new',queries:['Arijit Singh','Karan Aujla','Diljit Dosanjh','Shreya Ghoshal']},
    {key:'getupMix',name:'Get Up! Mix',sub:'High-energy bangers',cls:'t-getup',queries:['Badshah','Karan Aujla','Shubh','Yo Yo Honey Singh']}
  ]
};
/* Title me ye shabd = search-result gaana, curated list me nahi aayega */
const AM_BROWSE_BAN_WORDS=['night','vibe','vibes','chill','party','workout','gym','mix','lofi','hits','trending','bollywood','punjabi','haryanvi','playlist','jukebox','nonstop','mashup','remix','slowed','reverb','karaoke','instrumental','ringtone','cover','version','sped','8d','dj','songs','song','top','best','new','latest','romantic','dance','energy','heat','late','getup'];
function amBrowseNorm(t){return String(t||'').toLowerCase().replace(/\([^)]*\)/g,' ').replace(/\[[^\]]*\]/g,' ').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();}
/* BROWSE JUNK STRICT (Vijay 2026-12-31): pen par Late Night me junk aaya —
   'atif aslam' (Ambient Aura), 'laundry room organization',
   'wedding crashers', 'cubing' (Calming Cadence), aur Tum Hi Ho /
   Apna Bana Le / Bol Do Na Zara ke duplicates. Ab primary artist curated
   artist se match hona hi chahiye, lowercase/artist-naam title bahar,
   playCount threshold, aur dedupe normalized BASE title par
   ('(From "Aashiqui 2")' wala variant bhi wahi gaana). */
function amBrowseBaseTitle(name){
  let t=String(name||'');
  t=t.replace(/\([^)]*\)/g,' ').replace(/\[[^\]]*\]/g,' ');
  t=t.split(/\s+-\s+/)[0]; /* 'Tum Hi Ho - From Aashiqui 2' -> 'Tum Hi Ho' */
  t=t.replace(/\b(from|feat\.?|ft\.?|featuring)\b.*$/i,' ');
  return amBrowseNorm(t);
}
function amBrowsePrimaryArtist(t){
  return String((t&&t.artist)||'').split(',')[0].split('&')[0].split(/\bfeat\.?\b/i)[0].trim();
}
function amBrowseArtistMatches(primary,expected){
  const a=amBrowseNorm(primary),e=amBrowseNorm(expected);
  if(!a||!e)return false;
  const aliases={'yo yo honey singh':['yo yo honey singh','honey singh']};
  const opts=aliases[e]||[e];
  return opts.some(o=>a===o||a.replace(/ /g,'')===o.replace(/ /g,'')||a.endsWith(' '+o)||o.endsWith(' '+a));
}
const AM_BROWSE_MIN_PLAY=50000;      /* isse neeche = junk/ambient upload */
const AM_BROWSE_STRICT_PLAY=300000;  /* pehle sirf pakke popular gaane */
function amBrowseCleanTracks(list,def,opts){
  opts=opts||{};
  const ban=new Set(AM_BROWSE_BAN_WORDS);
  amBrowseNorm(def&&def.name).split(' ').forEach(w=>{if(w.length>2)ban.add(w);});
  const expected=opts.artist?[opts.artist]:((def&&def.queries)||[]);
  const minPlay=(opts.minPlay!=null)?opts.minPlay:AM_BROWSE_MIN_PLAY;
  const cap=opts.cap||5;
  const seen=new Set(),perArtist={},out=[];
  (list||[]).forEach(t=>{
    if(!t||!t.url||!t.name)return;
    const base=amBrowseBaseTitle(t.name);
    if(!base||base.split(' ').some(w=>ban.has(w)))return;
    /* MANAGER JUNK FILTER (2027-01-01): base title bracket/dash ke
       baad wala hissa kaat deta hai, isliye 'KALYANI (Remix)',
       'Saiyaara Reprise - Female', 'Ez-Ez Eclipsa Audio' jaise
       variant nikal jaate the. Hard junk shabd poore title me
       dekho, bracket ke andar bhi. */
    const fullWords=String(t.name).toLowerCase().replace(/[^a-z0-9 ]/g,' ').split(/\s+/);
    if(fullWords.some(w=>['remix','slowed','reverb','karaoke','lofi','mashup','instrumental','ringtone','sped','nightcore','reprise','eclipsa'].includes(w)))return;
    const primary=amBrowsePrimaryArtist(t);
    if(!primary||/various|unknown|ambient|calming|lofi|beats|karaoke/i.test(primary))return;
    /* Curated artist credit me hona chahiye — search me aaya har gaana
       nahi. MANAGER FIX (2026-12-31): sirf pehla primary nahi, poori
       credit list dekho; Bollywood me pehla naam composer hota hai
       (Sachin-Jigar, Mithoon) aur singer baad me, warna Arijit row
       khali ho jati thi. */
    const credited=String(t.artist||'').split(',').map(x=>x.trim()).filter(Boolean);
    if(expected.length&&!expected.some(e=>credited.some(c=>amBrowseArtistMatches(c,e))))return;
    /* Title artist ka naam ya query hi ho to junk ('atif aslam') */
    if(expected.some(e=>base===amBrowseNorm(e))||base===amBrowseNorm(primary))return;
    const plays=Number(t.playCount||0);
    if(plays<minPlay)return;
    /* MANAGER JUNK FILTER (2026-12-31): compilation album wala gaana
       ('Trending Bollywood 1 Min Mix', 'Haryanvi Super Hit Songs',
       'Latest Punjabi Dance Songs', 'Best of 2026') curated list me
       nahi — asli album/single wala variant hi aayega. 75s se chhota
       = 1-min mix / ringtone type, wo bhi bahar. */
    const alb=String(t.album||'');
    if(alb&&/\b(hits|hit songs|trending|jukebox|mashup|non ?stop|best of|wrapped|1 min|super ?hit|hit song)\b/i.test(alb))return;
    if(alb&&/\b(latest|top|hot|party|wedding|dance|romantic|love|new)\b[^/]*\b(songs|mix)\b/i.test(alb))return;
    const dur=Number(t.duration||0);
    if(dur>0&&dur<75)return;
    /* Poora lowercase title = junk upload ('cubing', 'laundry room
       organization'); sirf bahut popular ho to asli stylized title maan lo */
    const raw=String(t.name);
    if(!/[A-Z]/.test(raw)&&/[a-z]/.test(raw)&&plays<2000000)return;
    if(!t.img||/unsplash/.test(t.img))return;
    /* Dedupe BASE title par — artist/order/From-movie suffix ignore */
    if(seen.has(base)||(t.saavnId&&seen.has('id:'+t.saavnId)))return;
    const ak=amBrowseNorm(primary);
    if((perArtist[ak]||0)>=cap)return;
    seen.add(base);if(t.saavnId)seen.add('id:'+t.saavnId);
    perArtist[ak]=(perArtist[ak]||0)+1;
    out.push(t);
  });
  return out;
}
async function amBrowseCuratedFetch(def,want){
  const queries=(def&&def.queries&&def.queries.length)?def.queries:[];
  const perQuery=await Promise.all(queries.map(q=>searchJioSaavnTracks(q,20).catch(()=>[])));
  /* Har artist pool: primary-artist match + playCount sort (duplicate
     variants me sabse popular pehle, base-title dedupe use hi rakhega),
     phir round-robin interleave — playlist jaisa mix, artist order fix */
  const buildPools=minPlay=>perQuery.map((l,i)=>amBrowseCleanTracks(
    [...(l||[])].sort((a,b)=>(b.playCount||0)-(a.playCount||0)),def,
    {artist:queries[i],minPlay:minPlay}));
  const interleave=pools=>{
    const merged=[];let added=true;
    while(added){added=false;pools.forEach(p=>{if(p.length){merged.push(p.shift());added=true;}});}
    return merged;
  };
  let merged=interleave(buildPools(AM_BROWSE_STRICT_PLAY));
  if(amBrowseCleanTracks(merged,def).length<(want||25)){
    /* Kam pade to threshold ghatao, par primary-artist/junk filter wahi */
    merged=merged.concat(interleave(buildPools(AM_BROWSE_MIN_PLAY)));
  }
  return amBrowseCleanTracks(merged,def).slice(0,want||25);
}
function amBrowseEsc(t){return String(t==null?'':t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function amBrowseCss(){
  if(document.getElementById('am-browse-css'))return;
  const st=document.createElement('style');st.id='am-browse-css';
  st.textContent=`
  /* BROWSE ALIGNMENT (Vijay 2026-12-31): ek hi 20px edge line sab
     sections par. Screen ka purana 20px padding + section 20px = double
     40px ho raha tha, isliye screen side padding zero, sections 20px. */
  #playlist-screen{background:#000!important;padding-left:0!important;padding-right:0!important;width:100%;box-sizing:border-box}
  #playlist-screen #song-list-container{width:100%;max-width:none;margin:0;box-sizing:border-box}
  #playlist-screen .playlist-header{padding:max(18px,env(safe-area-inset-top)) 20px 12px;margin:0;width:100%;box-sizing:border-box}
  #playlist-screen .playlist-header h2{font-size:34px;font-weight:800;letter-spacing:-.8px;color:#fff;margin:0}
  /* BROWSE HEADER ICONS HIDE (Vijay 2026-12-31): settings + plus
     sirf disappear, DOM/handlers/logic active rahenge. */
  #playlist-screen .playlist-header .header-icons{display:none!important}
  .amb{width:100%;max-width:none;margin:0;box-sizing:border-box;padding-bottom:170px;color:#fff;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display",sans-serif}
  .amb-sec-head{display:flex;align-items:center;justify-content:space-between;padding:22px 20px 12px;box-sizing:border-box}
  .amb-sec-title{font-size:21px;font-weight:700;letter-spacing:-.4px;margin:0}
  .amb-sec-more{font-size:15px;color:#fa2d48;font-weight:500;background:none;border:none;cursor:pointer}
  .amb-hero-row{display:flex;gap:14px;overflow-x:auto;padding:4px 20px 8px;scroll-padding-inline:20px;box-sizing:border-box;scroll-snap-type:x mandatory;scrollbar-width:none}
  .amb-hero-row::-webkit-scrollbar,.amb-silk-row::-webkit-scrollbar{display:none}
  .amb-hero-card{flex:0 0 86%;max-width:340px;scroll-snap-align:start;cursor:pointer}
  .amb-hero-kicker{font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:rgba(255,255,255,.58);margin-bottom:2px}
  .amb-hero-name{font-size:20px;font-weight:700;letter-spacing:-.3px}
  .amb-hero-sub{font-size:15px;color:rgba(255,255,255,.58);margin-bottom:8px}
  .amb-hero-art{position:relative;width:100%;height:190px;border-radius:14px;overflow:hidden;box-shadow:0 14px 30px rgba(0,0,0,.55);background:#3a3a3c}
  .amb-hero-art img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:1;opacity:.92}
  .amb-silk{position:absolute;inset:-38%;filter:blur(24px) saturate(155%);animation:ambSilk 11s ease-in-out infinite alternate;will-change:transform;opacity:.38;z-index:2;mix-blend-mode:screen;pointer-events:none}
  @keyframes ambSilk{0%{transform:translate(0,0) rotate(0) scale(1)}50%{transform:translate(-8%,6%) rotate(16deg) scale(1.12)}100%{transform:translate(7%,-7%) rotate(-14deg) scale(1.06)}}
  .amb-t-heavy{background:radial-gradient(circle at 20% 25%,#ffdd00 0,transparent 55%),radial-gradient(circle at 80% 30%,#ff6a00 0,transparent 58%),linear-gradient(135deg,#f7971e,#d34200)}
  .amb-t-fav{background:radial-gradient(circle at 25% 20%,#b44cff 0,transparent 55%),radial-gradient(circle at 75% 40%,#4b3dff 0,transparent 58%),linear-gradient(135deg,#5c27fe,#2f1c8f)}
  .amb-t-getup{background:radial-gradient(circle at 20% 20%,#ff2a2a 0,transparent 55%),radial-gradient(circle at 85% 35%,#ff9900 0,transparent 55%),linear-gradient(135deg,#ff3b1f,#a30029)}
  .amb-t-chill{background:radial-gradient(circle at 25% 20%,#00f5d4 0,transparent 55%),radial-gradient(circle at 80% 35%,#0096c7 0,transparent 58%),linear-gradient(135deg,#00a896,#026670)}
  .amb-t-new{background:radial-gradient(circle at 20% 25%,#ff4d8d 0,transparent 55%),radial-gradient(circle at 80% 30%,#ff758f 0,transparent 58%),linear-gradient(135deg,#ff3e7f,#b5179e)}
  .amb-hero-overlay{position:relative;z-index:3;height:100%;padding:14px 16px;display:flex;flex-direction:column;justify-content:flex-end;background:linear-gradient(180deg,transparent 40%,rgba(0,0,0,.55))}
  .amb-hero-overlay-txt{font-size:13px;font-weight:500;color:rgba(255,255,255,.92)}
  .amb-charts{padding:0 20px;box-sizing:border-box}
  .amb-chart-row{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:.5px solid rgba(255,255,255,.12);cursor:pointer}
  .amb-chart-rank{width:18px;font-size:16px;font-weight:700;color:rgba(255,255,255,.58);text-align:center}
  .amb-chart-thumb{width:48px;height:48px;border-radius:8px;flex-shrink:0;object-fit:cover;background:#141416}
  .amb-chart-info{flex:1;min-width:0}
  .amb-chart-song{font-size:15.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .amb-chart-artist{font-size:13px;color:rgba(255,255,255,.58);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .amb-moods{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;padding:0 20px;box-sizing:border-box}
  .amb-mood{height:62px;border-radius:12px;padding:12px 14px;display:flex;align-items:flex-end;font-size:16px;font-weight:700;letter-spacing:-.2px;cursor:pointer;color:#fff}
  .amb-mood:active{transform:scale(.97)}
  .amb-m-punjabi{background:linear-gradient(135deg,#ff6a00,#ee0979)} .amb-m-haryanvi{background:linear-gradient(135deg,#8e2de2,#4a00e0)}
  .amb-m-chill{background:linear-gradient(135deg,#0096c7,#023e8a)} .amb-m-party{background:linear-gradient(135deg,#ff2d55,#ff9500)}
  .amb-m-workout{background:linear-gradient(135deg,#11998e,#38ef7d);color:#000} .amb-m-bollywood{background:linear-gradient(135deg,#b5179e,#7209b7)}
  .amb-silk-row{display:flex;gap:14px;overflow-x:auto;padding:4px 20px 10px;scroll-padding-inline:20px;box-sizing:border-box;scroll-snap-type:x mandatory;scrollbar-width:none}
  .amb-silk-row.amb-grid{display:grid;grid-template-columns:repeat(2,1fr);overflow:visible}
  .amb-silk-card{flex:0 0 165px;scroll-snap-align:start;cursor:pointer}
  .amb-silk-cover{position:relative;width:165px;height:165px;border-radius:12px;overflow:hidden;box-shadow:0 10px 24px rgba(0,0,0,.5);background:#141416}
  .amb-grid .amb-silk-cover{width:100%;height:auto;aspect-ratio:1}
  .amb-silk-cover img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.9;z-index:1}
  .amb-silk-txt{position:relative;z-index:2;height:100%;padding:12px;display:flex;flex-direction:column;justify-content:space-between}
  .amb-silk-badge{font-size:11px;font-weight:700;opacity:.92}
  .amb-silk-title-in{font-size:18px;font-weight:800;line-height:1.05;text-shadow:0 2px 10px rgba(0,0,0,.45)}
  .amb-card-title{margin-top:7px;font-size:14px;font-weight:600}
  .amb-card-sub{margin-top:2px;font-size:12px;color:rgba(255,255,255,.58)}
  .amb-loading{padding:26px 20px;color:rgba(255,255,255,.58);font-size:14px;text-align:center}
  /* BROWSE CARD CLEAN (Vijay 2026-12-31): koi shuffle icon, stroke/ring
     ya playing message nahi — card simple, behavior wahi pehla tap
     shuffle, dusra tap open. */
`;
  document.head.appendChild(st);
}
/* QUEUE SOURCE LOGIC (Vijay 2026-12-31): queue drawer ko pata ho
   gaana kis section se chal raha hai.
   - Browse cards / playlist (hero, mood, curated, detail) = Playlist tab
   - Browse Top Charts = Straight
   - Home row = Straight (purana rule), Search = Smart (purana rule)
   - Straight/Playlist ke gaane khatam = khud Smart par move (nextSong)
   Source yahan record hota hai, drawer isi se tab/subtitle decide karta hai. */
window._amQueueSource=window._amQueueSource||null;
function amSetQueueSource(mode,section,name){
  window._amQueueSource={mode:mode,section:section||'',name:name||''};
}
function amBrowsePlayList(list,idx,shuffle,source){
  if(!list||!list.length)return;
  const mode=(source&&source.mode==='straight')?'straight':'playlist';
  const name=(source&&source.name)||'Browse';
  amSetQueueSource(mode,'Browse',name);
  if(mode==='straight'){
    /* Top Charts: Straight queue, chart ke order me */
    window._straightRowQueue={title:name,items:list.map(song=>({song:song,libIdx:null})),pos:idx};
    window._activeSaavnQueue=null;
    try{playerQueueMode='straight';localStorage.setItem('player_queue_mode','straight');}catch(e){}
    playSelectedCloudSong(list[idx],{noMaximize:true});
  }else{
    window._straightRowQueue=null;
    window._activeSaavnQueue=shuffle?[...list].sort(()=>Math.random()-.5):[...list];
    window._activeSaavnQueueIdx=shuffle?0:idx;
    window._activeHomePlName=name;
    try{playerQueueMode='playlist';localStorage.setItem('player_queue_mode','playlist');}catch(e){}
    playSelectedCloudSong(window._activeSaavnQueue[window._activeSaavnQueueIdx],{noMaximize:true});
  }
  if(typeof updatePlayerModeButtonUI==='function'&&typeof findPlayerModeButton==='function')updatePlayerModeButtonUI(findPlayerModeButton());
  if(typeof renderAppleQueueDrawer==='function')renderAppleQueueDrawer();
}
/* BROWSE CARD TAP (Vijay 2026-12-31): hero/mood/curated card par
   pehla tap = playlist shuffle play (mini me, maximize nahi),
   dusra tap usi card par jab wahi playlist baj rahi ho = open.
   Dusri playlist/gaana baj jaye to card phir pehle-tap par aa jata hai
   (queue reference match se pata chalta hai). Card par koi icon/stroke/
   message nahi (BROWSE CARD CLEAN). */
async function amBrowseCardTap(cardId,def,seed,title,sub){
  window._amBrowseCardLists=window._amBrowseCardLists||{};
  const stored=window._amBrowseCardLists[cardId];
  if(window._amBrowsePlayingCard===cardId&&window._activeSaavnQueue===window._amBrowseQueueRef&&stored&&stored.length){
    amBrowseOpenDetail(title,sub,def,stored);return;
  }
  if(window._amBrowseTapBusy)return;
  window._amBrowseTapBusy=cardId;
  try{
    let list=amBrowseCleanTracks(Array.isArray(seed)?seed:[],def);
    if(list.length<5){
      try{const more=await amBrowseCuratedFetch(def,25);if(more&&more.length)list=more;}catch(e){}
    }
    if(!list.length)return;
    amBrowsePlayList(list,0,true,{mode:'playlist',name:title}); /* shuffle, mini, Playlist tab */
    window._amBrowsePlayingCard=cardId;
    window._amBrowseQueueRef=window._activeSaavnQueue;
    window._amBrowseCardLists[cardId]=list;
  }finally{window._amBrowseTapBusy=null;}
}
/* BROWSE PLAYLIST GRADIENT (Vijay 2026-12-31): Browse ke andar jo
   playlist khule usme bhi wahi silk gradient header jo baaki playlists
   me hai — category/hero/mix ke cover rang se match, animation sirf
   Play/Shuffle tak, phir blend se solid same color gaano ke peeche,
   black band nahi. cls -> hue map cover gradient ke rang se liya hai. */
const AM_BROWSE_HUES={'t-heavy':32,'t-fav':272,'t-getup':4,'t-chill':174,'t-new':336,
  'm-punjabi':24,'m-haryanvi':265,'m-chill':200,'m-party':345,'m-workout':150,'m-bollywood':305};
async function amBrowseOpenDetail(title,sub,def,seed){
  const old=document.getElementById('home-saavn-pl-page');if(old)old.remove();
  const page=document.createElement('div');page.id='home-saavn-pl-page';
  const _ambSeed=(def&&(def.key||def.name))||title;
  const _ambHue=(def&&AM_BROWSE_HUES[def.cls]!=null)?AM_BROWSE_HUES[def.cls]:undefined;
  const _ambPal=amGradientPalette(_ambSeed,_ambHue);
  page.style.cssText=`position:fixed;inset:0;z-index:19400;background:${_ambPal.solid};--pl-solid:${_ambPal.solid};overflow-y:auto;-webkit-overflow-scrolling:touch;padding-bottom:170px;transform:translateX(100%);transition:transform .32s cubic-bezier(.22,1,.36,1)`;
  page.innerHTML=`<div class="am-pl-anim-header" style="position:relative;padding-top:max(14px,env(safe-area-inset-top));background:${_ambPal.solid};--pl-solid:${_ambPal.solid}">
    ${amPlaylistHeaderAnimHTML(_ambSeed,_ambHue)}
    <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 20px;position:relative;z-index:2">
      <button onclick="closeHomeSaavnPlaylist()" style="width:36px;height:36px;border-radius:50%;border:.5px solid rgba(255,255,255,.22);background:rgba(0,0,0,.34);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);color:#fff;font-size:20px;cursor:pointer">‹</button>
    </div>
    <div class="am-silk-header-space" aria-hidden="true"></div>
    <div style="display:flex;flex-direction:column;align-items:center;text-align:center;padding:6px 26px 30px;position:relative;z-index:2">
      <h1 style="font-size:28px;font-weight:800;color:#fff;margin:0;letter-spacing:-.5px">${amBrowseEsc(title)}</h1>
      <p id="amb-detail-sub" style="color:rgba(255,255,255,.72);margin:5px 0 0;font-size:14px;font-weight:500">${amBrowseEsc(sub||'')}</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;width:100%;margin-top:18px">
        <button id="amb-detail-play" style="height:46px;border-radius:23px;border:none;background:#fff;color:#000;font-size:15px;font-weight:700;cursor:pointer">▶ Play</button>
        <button id="amb-detail-shuffle" style="height:46px;border-radius:23px;border:.5px solid rgba(255,255,255,.2);background:rgba(255,255,255,.16);color:#fff;font-size:15px;font-weight:600;cursor:pointer">⇄ Shuffle</button>
      </div>
    </div></div>
    <div id="amb-detail-tracks" class="am-pl-songs-solid" style="padding:4px 20px 20px;background:${_ambPal.solid}"><p style="text-align:center;padding:30px;color:rgba(255,255,255,.6)">Loading songs...</p></div>`;
  document.documentElement.style.setProperty('--pl-solid',_ambPal.solid);
  document.body.appendChild(page);
  if(typeof amCanvasCoversScan==='function')amCanvasCoversScan();
  void page.offsetWidth;
  requestAnimationFrame(()=>{if(page.isConnected)page.style.transform='translateX(0)';});
  if(window.__amDockSnapshot)window.__amDockSnapshot(360);
  /* BROWSE CURATED FILTER: seed bhi saaf karo, kam pade to artist-query
     curated fetch — literal search query kabhi nahi */
  let list=amBrowseCleanTracks(Array.isArray(seed)?seed:[],def);
  if(list.length<15){try{const more=await amBrowseCuratedFetch(def,25);if(more&&more.length)list=more;}catch(e){}}
  if(!page.isConnected)return;
  window._amBrowseDetailList=list;window._amBrowseDetailTitle=title;
  const subEl=document.getElementById('amb-detail-sub');
  const listEl=document.getElementById('amb-detail-tracks');
  if(subEl)subEl.textContent=list.length?`${list.length} Songs`:'Could not load songs';
  if(listEl)listEl.innerHTML=list.map((t,i)=>`
    <div onclick="amBrowsePlayList(window._amBrowseDetailList,${i},false,{mode:'playlist',name:window._amBrowseDetailTitle})" style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:.5px solid rgba(255,255,255,.12);cursor:pointer">
      <img src="${amBrowseEsc(t.img||defaultImg)}" loading="lazy" style="width:46px;height:46px;border-radius:8px;object-fit:cover;flex-shrink:0">
      <div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:500;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${amBrowseEsc(t.name)}</div>
      <div style="font-size:12.5px;color:rgba(255,255,255,.65);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${amBrowseEsc(t.artist)}</div></div>
      <span style="color:rgba(255,255,255,.55);font-size:14px">⋯</span></div>`).join('');
  const pb=document.getElementById('amb-detail-play');if(pb)pb.onclick=()=>amBrowsePlayList(list,0,false,{mode:'playlist',name:title});
  const sb=document.getElementById('amb-detail-shuffle');if(sb)sb.onclick=()=>amBrowsePlayList(list,0,true,{mode:'playlist',name:title});
  if(window.__amDockSnapshot)window.__amDockSnapshot(0);
}
function amBrowseRender(container,data){
  /* BROWSE CURATED FILTER: cached purani lists bhi render se pehle saaf */
  if(data){[...AM_BROWSE_DEFS.heroes,AM_BROWSE_DEFS.charts,...AM_BROWSE_DEFS.mixes].forEach(d=>{if(data[d.key])data[d.key]=amBrowseCleanTracks(data[d.key],d);});}
  window._amBrowseLists=data||{};
  const L=window._amBrowseLists;
  const heroHtml=AM_BROWSE_DEFS.heroes.map(h=>{
    const list=L[h.key]||[];
    /* HERO ART FIX: pehla valid real cover wala track (default/placeholder skip) */
    const first=list.find(t=>t&&t.img&&!/unsplash/.test(t.img))||list[0]||{};
    const artists=[...new Set(list.slice(0,3).map(t=>String(t.artist||'').split(',')[0].trim()).filter(Boolean))].join(', ');
    return `<div class="amb-hero-card" data-amb-hero="${h.key}" data-amb-card="hero:${h.key}">
      <div class="amb-hero-kicker">${h.kicker}</div><div class="amb-hero-name">${h.name}</div><div class="amb-hero-sub">${h.sub}</div>
      <div class="amb-hero-art amb-${h.cls}">${first.img?`<img src="${amBrowseEsc(first.img)}" loading="eager" referrerpolicy="no-referrer" onerror="this.remove()">`:''}<div class="amb-silk amb-${h.cls}"></div>
      <div class="amb-hero-overlay"><div class="amb-hero-overlay-txt">${amBrowseEsc(artists?artists+' & more. ':h.desc)}</div></div></div></div>`;
  }).join('');
  const charts=L.charts||[];
  const chartHtml=charts.slice(0,window._amBrowseChartsAll?15:6).map((t,i)=>`
    <div class="amb-chart-row" data-amb-chart="${i}"><span class="amb-chart-rank">${i+1}</span>
    <img class="amb-chart-thumb" src="${amBrowseEsc(t.img||defaultImg)}" loading="lazy">
    <div class="amb-chart-info"><div class="amb-chart-song">${amBrowseEsc(t.name)}</div><div class="amb-chart-artist">${amBrowseEsc(t.artist)}</div></div>
    <span style="color:rgba(255,255,255,.4);font-size:18px;padding:4px">⋯</span></div>`).join('');
  const moodHtml=AM_BROWSE_DEFS.moods.map((m,i)=>`<div class="amb-mood amb-${m.cls}" data-amb-mood="${i}" data-amb-card="mood:${m.name}"><span>${m.name}</span></div>`).join('');
  const mixHtml=AM_BROWSE_DEFS.mixes.map(m=>{
    const _ml=L[m.key]||[];const first=_ml.find(t=>t&&t.img&&!/unsplash/.test(t.img))||_ml[0]||{};
    return `<div class="amb-silk-card" data-amb-mix="${m.key}" data-amb-card="mix:${m.key}">
      <div class="amb-silk-cover amb-${m.cls}">${first.img?`<img src="${amBrowseEsc(first.img)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:''}<div class="amb-silk amb-${m.cls}"></div>
      <div class="amb-silk-txt"><span class="amb-silk-badge">Music</span><span class="amb-silk-title-in">${m.name.replace(' ','<br>')}</span></div></div>
      <div class="amb-card-title">${m.name}</div><div class="amb-card-sub">${m.sub}</div></div>`;
  }).join('');
  container.innerHTML=`<div class="amb">
    <div class="amb-hero-row">${heroHtml}</div>
    <div class="amb-sec-head"><h2 class="amb-sec-title">Top Charts • India</h2><button class="amb-sec-more" id="amb-charts-more">${window._amBrowseChartsAll?'Show Less':'See All'}</button></div>
    <div class="amb-charts">${chartHtml||'<div class="amb-loading">Charts load nahi hue — internet check karke Browse dobara kholo.</div>'}</div>
    <div class="amb-sec-head"><h2 class="amb-sec-title">Moods &amp; Genres</h2></div>
    <div class="amb-moods">${moodHtml}</div>
    <div class="amb-sec-head"><h2 class="amb-sec-title">Curated for You</h2><button class="amb-sec-more" id="amb-curated-more">${window._amBrowseCuratedGrid?'Show Less':'See All'}</button></div>
    <div class="amb-silk-row${window._amBrowseCuratedGrid?' amb-grid':''}">${mixHtml}</div>
  </div>`;
  container.querySelectorAll('[data-amb-hero]').forEach(el=>el.onclick=()=>{
    const h=AM_BROWSE_DEFS.heroes.find(x=>x.key===el.dataset.ambHero);
    if(h)amBrowseCardTap('hero:'+h.key,h,L[h.key],h.name,h.sub);
  });
  container.querySelectorAll('[data-amb-chart]').forEach(el=>el.onclick=()=>amBrowsePlayList(L.charts,Number(el.dataset.ambChart),false,{mode:'straight',name:'Top Charts • India'})); /* QUEUE SOURCE: Top Charts = Straight */
  container.querySelectorAll('[data-amb-mood]').forEach(el=>el.onclick=()=>{
    const m=AM_BROWSE_DEFS.moods[Number(el.dataset.ambMood)];
    if(m)amBrowseCardTap('mood:'+m.name,m,(window._amBrowseCardLists||{})['mood:'+m.name]||[],m.name,'Moods & Genres');
  });
  container.querySelectorAll('[data-amb-mix]').forEach(el=>el.onclick=()=>{
    const m=AM_BROWSE_DEFS.mixes.find(x=>x.key===el.dataset.ambMix);
    if(m)amBrowseCardTap('mix:'+m.key,m,L[m.key],m.name,m.sub);
  });
  const cm=document.getElementById('amb-charts-more');
  if(cm)cm.onclick=()=>{window._amBrowseChartsAll=!window._amBrowseChartsAll;amBrowseRender(container,L);};
  const um=document.getElementById('amb-curated-more');
  if(um)um.onclick=()=>{window._amBrowseCuratedGrid=!window._amBrowseCuratedGrid;amBrowseRender(container,L);};
  if(window.__amDockSnapshot)window.__amDockSnapshot(0);
}
async function amRenderBrowse(){
  const container=document.getElementById('song-list-container');
  if(!container)return;
  amBrowseCss();
  let cached=null;
  try{const raw=localStorage.getItem(AM_BROWSE_CACHE_KEY);if(raw)cached=JSON.parse(raw);}catch(e){}
  if(cached&&cached.data){amBrowseRender(container,cached.data);
    /* HERO ART FIX: cached heroes me real art na ho to TTL ke andar bhi refresh */
    const _heroArtOk=AM_BROWSE_DEFS.heroes.every(h=>(cached.data[h.key]||[]).some(t=>t&&t.img&&!/unsplash/.test(t.img)));
    if(_heroArtOk&&Date.now()-(cached.ts||0)<AM_BROWSE_TTL_MS)return;}
  else container.innerHTML='<div class="amb"><div class="amb-loading">Browse load ho raha hai...</div></div>';
  if(window._amBrowseFetching)return;
  window._amBrowseFetching=true;
  try{
    const jobs=[...AM_BROWSE_DEFS.heroes,AM_BROWSE_DEFS.charts,...AM_BROWSE_DEFS.mixes];
    const results=new Array(jobs.length);let _ji=0;
    await Promise.all([0,1,2].map(async()=>{while(_ji<jobs.length){const i=_ji++;results[i]=await amBrowseCuratedFetch(jobs[i],15).catch(()=>[]);}}));
    const data={};let any=false;
    jobs.forEach((j,i)=>{data[j.key]=results[i]||[];if(data[j.key].length)any=true;});
    if(any){
      try{localStorage.setItem(AM_BROWSE_CACHE_KEY,JSON.stringify({ts:Date.now(),data}));}catch(e){}
      if(document.getElementById('playlist-screen')?.style.display!=='none')amBrowseRender(container,data);
    }else if(!cached){amBrowseRender(container,data);}
  }catch(e){if(!cached)amBrowseRender(container,{});}
  window._amBrowseFetching=false;
}

/* BROWSE BLANK (Vijay 2026-12-30): Browse view khali — gaane yahan nahi,
   sirf Library > Songs me dikhenge (amLibrarySongEntries). Yahan baad me
   kuchh or add hoga. Purana browse-list code neeche rakha hai; wapas lane
   ke liye AM_BROWSE_BLANK = false kar do. */
const AM_BROWSE_BLANK = false; /* BROWSE DEMO LOOK: ab Browse demo jaisa hai */
async function renderPlaylist() {
    const container = document.getElementById('song-list-container');
    if (!container) return;
    if (!AM_BROWSE_BLANK) { amRenderBrowse(); return; }

    const isOffline = !navigator.onLine;
    const fragment = document.createDocumentFragment();

    for (let index = 0; index < playlist.length; index++) {
        const song = playlist[index];
        if (!song) continue;

        const div = document.createElement('div');
        div.className = "song-item";
        div.id = `browse-row-${index}`;
        div.dataset.songIdx = index;
        div.style.contentVisibility = "auto";
        div.style.containIntrinsicSize = "68px";

        const isCurrent = (!window.__tempPlayingSong && index === currentIndex);

        const isPaused = isCurrent && audio && audio.paused;
        const isSelected = selectedSongIndices.has(index);

        if (isMultiSelectMode && isSelected) {
            div.style.background = "rgba(255, 59, 48, 0.14)";
            div.style.borderRadius = "12px";
        }

        const songImg = song.img || defaultImg;

        div.innerHTML = `
            <div class="song-info-container" style="display: flex; align-items: center; flex: 1; min-width: 0; cursor: pointer;">
                ${isMultiSelectMode ? `
                    <div class="multi-select-check" style="margin-right: 12px; flex-shrink: 0; font-size: 20px; color: ${isSelected ? '#ff3b30' : 'rgba(255,255,255,0.35)'};">
                        <i class="${isSelected ? 'fas fa-check-circle' : 'far fa-circle'}"></i>
                    </div>
                ` : ''}
                <img src="${songImg}" loading="lazy" style="flex-shrink: 0;">
                <div style="min-width: 0; flex: 1;">
                    <h4 style="color: ${isCurrent ? '#1DB954' : 'white'}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${song.name || 'Unknown Title'}</h4>
                    <p style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${song.artist || 'Unknown Artist'}</p>
                </div>
            </div>
            <div style="display: ${isMultiSelectMode ? 'none' : 'flex'}; align-items: center; gap: 12px; flex-shrink: 0;">
                <div class="status-container">
                    ${isCurrent ? `
                        <div class="playing-animation ${isPaused ? 'paused' : ''}">
                            <span></span><span></span><span></span>
                        </div>` : ''}
                </div>
                <div class="song-menu-btn" onclick="event.stopPropagation(); openSongMenu(event, ${index})">
                    <i class="fas fa-ellipsis-v"></i>
                </div>
            </div>`;

        const infoBox = div.querySelector('.song-info-container');
        let pressTimer = null;

        infoBox.addEventListener('touchstart', () => {
            pressTimer = setTimeout(() => {
                if (!isMultiSelectMode) enterMultiSelectMode(index);
            }, 520);
        }, { passive: true });
        infoBox.addEventListener('touchend', () => clearTimeout(pressTimer));
        infoBox.addEventListener('touchmove', () => clearTimeout(pressTimer));

        infoBox.onclick = () => {
            if (isMultiSelectMode) {
                toggleSongSelection(index);
            } else {
                loadSong(index);
            }
        };

        fragment.appendChild(div);
    }

    container.innerHTML = "";
    container.appendChild(fragment);

    if (typeof updatePlayingUI === "function") {
        updatePlayingUI();
    }

    // Offline cache check background mein parallel chalao
    if (isOffline) {
        caches.open('apple-music-v2').then(cache => {
            playlist.forEach((song, idx) => {
                if (!song || !song.url) return;
                cache.match(song.url).then(isCached => {
                    if (!isCached) {
                        const row = document.getElementById(`browse-row-${idx}`);
                        if (row) {
                            row.style.opacity = "0.3";
                            row.style.pointerEvents = "none";
                        }
                    }
                });
            });
        }).catch(() => {});
    }
}






/* =================  FIXED: SEEK BAR & LYRICS SYNC ENGINE ================= */
let lastActiveLyricIdx = -1;
let lastActiveLyricEl = null;

function resetLyricsScrollState() {
    lastActiveLyricIdx = -1;
    lastActiveLyricEl = null;
    const scroller = document.getElementById('lyrics-scroller');
    if (scroller) {
        scroller.style.transform = '';
        scroller.style.transition = '';
    }
    const container = document.getElementById('synced-lyrics-view');
    if (container) container.scrollTop = 0;
}

if (audio) {
    audio.ontimeupdate = () => {
        if (!audio.duration) return;

        const seekBar = document.getElementById('seek-bar');
        const currentText = document.getElementById('current');
        const durationText = document.getElementById('duration');

        // 1. Progress Bar & Time Update (seconds-based, drag ke time bar ko mat chhedo)
        const _seekBusy = seekBar && (seekBar._isDragging || Date.now() < (window._ignoreTimeUpdateUntil || 0));
        if (seekBar && !_seekBusy) { seekBar.max = audio.duration; seekBar.value = audio.currentTime; }
        if (currentText && !_seekBusy) currentText.innerText = formatTime(audio.currentTime);
        if (durationText) durationText.innerText = formatTime(audio.duration);

        // 2.  CLEAN CACHED LYRICS SCROLL ENGINE
        if (typeof currentLyrics !== 'undefined' && currentLyrics.length > 0) {
            const currentTime = audio.currentTime;
            let activeLine = null;

            for (let i = 0; i < currentLyrics.length; i++) {
                const line = currentLyrics[i];
                const next = currentLyrics[i + 1];
                if (currentTime >= line.time && (!next || currentTime < next.time)) {
                    activeLine = line;
                    break;
                }
            }

            // Sirf tabhi update karo jab line ACTUALLY change ho
            if (activeLine && activeLine.index !== lastActiveLyricIdx) {
                if (lastActiveLyricEl) lastActiveLyricEl.classList.remove('active');

                const el = document.getElementById(`line-${activeLine.index}`);
                const container = document.getElementById('synced-lyrics-view');
                const scroller = document.getElementById('lyrics-scroller');

                if (el && container && scroller) {
                    el.classList.add('active');
                    scroller.style.transform = '';
                    scroller.style.transition = '';
                    container.style.overflowY = 'auto';

                    const scrollPos = el.offsetTop - (container.clientHeight / 2) + (el.offsetHeight / 2);
                    container.scrollTo({ top: Math.max(0, scrollPos), behavior: 'smooth' });

                    lastActiveLyricIdx = activeLine.index;
                    lastActiveLyricEl = el;
                }
            }
        }
    };
}



// Drag karne par gaana aage-piche karne ke liye
function seekSong() { 
    if (audio && audio.duration) {
        const seekBar = document.getElementById('seek-bar');
        audio.currentTime = Number(seekBar.value) || 0;
    }
}



/* ================= STEP 1: MODAL & STORAGE CORE (UNIQUE KEY FIX) ================= */

function getSongKey(song) {
    if (!song) return null;
    if (song.driveId) return `drive:${song.driveId}`;
    if (song.localId) return `local:${song.localId}`;
    return song.url || song.name;
}

function resolveSongIndex(entry) {
    if (typeof entry === 'number') return entry;
    let idx = playlist.findIndex(s => s && getSongKey(s) === entry);
    if (idx === -1 && typeof entry === 'string' && entry.includes('/')) {
        const tail = entry.split('/').pop();
        idx = playlist.findIndex(s => s && s.url && s.url.endsWith(tail));
    }
    return idx;
}


function hasSongInList(list, songIndex) {
    if (!Array.isArray(list)) return false;
    const song = playlist[songIndex];
    const key = getSongKey(song);
    return list.includes(key) || list.includes(songIndex);
}

/* Popup layers: browse 3-dots = maximize player ke PEeche, player 3-dots = player ke Upar */
window.__menuTriggerLayer = 'browse';
function popupLayerZ(layer, offset = 0) {
    return String((layer === 'player' ? 1000005 : 900000) + offset);
}
function applyPopupLayer(el, layer, offset = 0) {
    if (el) el.style.setProperty('z-index', popupLayerZ(layer, offset), 'important');
}

function handleMenuAddPlaylist(bulkIndices = null, layer = null) {
    const popupLayer = layer || window.__menuTriggerLayer || 'browse';
    window.__actionModalLayer = popupLayer;
    const songMenu = document.getElementById('song-options-menu');
    if(songMenu) songMenu.style.display = 'none'; 

    if (Array.isArray(bulkIndices) && bulkIndices.length > 0) {
        currentModalIndices = [...bulkIndices];
        currentModalIndex = bulkIndices[0];
    } else {
        currentModalIndex = selectedMenuIndex;
        if (currentModalIndex === null || currentModalIndex === undefined) return;
        currentModalIndices = [currentModalIndex];
    }

    const firstSong = playlist[currentModalIndex];
    if (!firstSong) return;

    if (currentModalIndices.length > 1) {
        document.getElementById('modal-song-name').innerText = `${currentModalIndices.length} Songs Selected`;
        document.getElementById('modal-song-artist').innerText = "Add all selected tracks";
    } else {
        document.getElementById('modal-song-name').innerText = firstSong.name;
        document.getElementById('modal-song-artist').innerText = firstSong.artist;
    }

    updateTickUI('library', currentModalIndices.every(i => hasSongInList(userLibrary.songs, i)));
    updateTickUI('favourite', currentModalIndices.every(i => hasSongInList(userLibrary.favourites, i)));

    renderModalPlaylists();
    const modal = document.getElementById('action-modal');
    applyPopupLayer(modal, popupLayer);
    modal.style.display = 'flex';
}

function renderModalPlaylists() {
    const container = document.getElementById('modal-playlists-list');
    if(!container) return;
    container.innerHTML = "";

    Object.keys(userLibrary.playlists).forEach(name => {
        const isAdded = currentModalIndices.length > 0 && currentModalIndices.every(i => hasSongInList(userLibrary.playlists[name], i));
        const safeId = name.replace(/\s/g, '');
        
        container.innerHTML += `
            <div class="modal-option" onclick="toggleTick('playlist', '${name.replace(/'/g, "\\'")}')">
                <i class="fas fa-list-ul"></i>
                <span>${name}</span>
                <i class="fas fa-check-circle tick-icon ${isAdded ? 'active' : ''}" id="tick-pl-${safeId}"></i>
            </div>`;
    });
}

/* ================= STEP 2: TICK TOGGLE & STORAGE ================= */

function toggleTick(type, playlistName = null) {
    const tickId = playlistName ? `tick-pl-${playlistName.replace(/\s/g, '')}` : `tick-${type}`;
    const tickIcon = document.getElementById(tickId);
    if (!tickIcon || currentModalIndices.length === 0) return;

    const isActive = tickIcon.classList.contains('active');
    const keysToProcess = currentModalIndices.map(i => ({ idx: i, key: getSongKey(playlist[i]) })).filter(x => x.key);
    
    if (playlistName) {
        if (!isActive) {
            keysToProcess.forEach(({ idx, key }) => {
                if (!hasSongInList(userLibrary.playlists[playlistName], idx)) {
                    amClearTombstoneForSong(playlist[idx]); /* NONCLOUD: explicit add */
                    userLibrary.playlists[playlistName].push(key);
                }
            });
            tickIcon.classList.add('active');
        } else {
            const keySet = new Set(keysToProcess.map(x => x.key));
            const idxSet = new Set(keysToProcess.map(x => x.idx));
            userLibrary.playlists[playlistName] = userLibrary.playlists[playlistName].filter(item => !keySet.has(item) && !idxSet.has(item));
            tickIcon.classList.remove('active');
        }
    } else {
        const targetArray = type === 'library' ? userLibrary.songs : userLibrary.favourites;
        if (!isActive) {
            keysToProcess.forEach(({ idx, key }) => {
                if (!hasSongInList(targetArray, idx)) {
                    amClearTombstoneForSong(playlist[idx]); /* NONCLOUD: explicit add */
                    targetArray.push(key);
                    if (type === 'library') amMarkRecentlyAdded(playlist[idx]); /* RECENTLY ADDED SONGS */
                }
            });
            tickIcon.classList.add('active');
        } else {
            const keySet = new Set(keysToProcess.map(x => x.key));
            const idxSet = new Set(keysToProcess.map(x => x.idx));
            const filtered = targetArray.filter(item => !keySet.has(item) && !idxSet.has(item));
            if (type === 'library') {
                userLibrary.songs = filtered;
                keysToProcess.forEach(({ idx }) => amUnmarkRecentlyAdded(playlist[idx]));
            } else userLibrary.favourites = filtered;
            tickIcon.classList.remove('active');
        }
    }

    saveLibraryToDisk();
    if(typeof renderHomeScreen === "function") renderHomeScreen();
    if(document.getElementById('library-screen').style.display === 'block') {
        renderLibraryContent('playlists'); 
    }
}

function updateTickUI(type, status) {
    const tick = document.getElementById(`tick-${type}`);
    if(tick) status ? tick.classList.add('active') : tick.classList.remove('active');
}


/* ================= STEP 3: PLAYLIST DETAIL & OPEN LOGIC ================= */

function openPlaylistDetail(playlistName) {
    window.__amLibDetailOpen = true; /* LIBRARY DEMO LOOK: refresh detail ko na kuchle */
    const container = document.getElementById('library-content-area');
    const subNavs = document.querySelectorAll('.library-sub-nav');
    const libScreen = document.getElementById('library-screen');
    
    const libHeader = document.querySelector('#library-screen .playlist-header') || document.querySelector('.library-header');
    if(libHeader) libHeader.style.display = 'none'; 
    
    subNavs.forEach(nav => nav.style.setProperty('display', 'none', 'important'));
    container.classList.remove('grid-view');
    container.style.removeProperty('align-content');
    container.style.removeProperty('grid-auto-rows');
    container.style.background = 'transparent';

    if (libScreen) {
        libScreen.style.transition = 'background 0.5s ease';
    }

    const songEntries = userLibrary.playlists[playlistName] || [];
    const validIndices = songEntries.map(entry => resolveSongIndex(entry)).filter(idx => idx !== -1 && playlist[idx]);

    const firstSongImg = (validIndices.length > 0 && playlist[validIndices[0]] && playlist[validIndices[0]].img)
                         ? playlist[validIndices[0]].img
                         : defaultImg;

    const thumb = (userLibrary.playlistThumbs && userLibrary.playlistThumbs[playlistName]) 
                  ? userLibrary.playlistThumbs[playlistName] 
                  : firstSongImg;

    const safeName = playlistName.replace(/'/g, "\\'");
    const _plPal = amGradientPalette(playlistName);
    const _hasCustomCover = !!(userLibrary.playlistThumbs && userLibrary.playlistThumbs[playlistName]);

    container.innerHTML = `
              <div class="playlist-detail-header am-pl-anim-header" id="playlist-header-bg"
             style="display: flex; flex-direction: column; align-items: center; padding: 14px 20px 26px 20px; background: ${_plPal.solid}; position: relative; z-index: 50; --pl-solid:${_plPal.solid};">
            ${amPlaylistHeaderAnimHTML(playlistName)} /* ALL PLAYLISTS SILK (Vijay 2026-12-31): custom cover wali playlist me bhi wahi silk gradient */
            
                   <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; margin-top: 8px !important; margin-bottom: 6px; position: relative; z-index: 60;">


                <div onclick="backToLibraryPlaylists()" style="background: rgba(255,255,255,0.14); backdrop-filter: blur(15px); -webkit-backdrop-filter: blur(15px); width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor:pointer;">
                    <i class="fas fa-chevron-left" style="font-size: 15px; color: white;"></i>
                </div>

                <div style="position: relative;">
                    <div onclick="togglePlaylistHeaderMenu(event)" style="background: rgba(255,255,255,0.14); backdrop-filter: blur(15px); -webkit-backdrop-filter: blur(15px); width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor:pointer;">
                        <i class="fas fa-ellipsis-h" style="font-size: 15px; color: white;"></i>
                    </div>

                                     <div id="playlist-header-popup" onclick="event.stopPropagation()" style="display: none; position: absolute; top: 46px; right: 0; width: 198px; background: linear-gradient(145deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.06) 100%); backdrop-filter: blur(0px) saturate(19%); -webkit-backdrop-filter: blur(2px) saturate(19%); border: 1px solid rgba(255,255,255,0.28); border-bottom-color: rgba(255,255,255,0.1); border-right-color: rgba(255,255,255,0.1); border-radius: 30px; box-shadow: 0 20px 45px rgba(0,0,0,0.55), inset 0 1px 1px rgba(255,255,255,0.35); z-index: 99999; overflow: hidden; transform-origin: top right; opacity: 0; transform: scale(0.75) translateY(-8px); transition: transform 0.34s cubic-bezier(0.22, 1.25, 0.36, 1), opacity 0.22s ease;">
                        <div onclick="closeAllPlaylistPopups(); document.getElementById('pl-cover-upload').click();" style="padding: 14px 18px; display: flex; align-items: center; justify-content: space-between; color: white; font-size: 14.5px; font-weight: 500; cursor: pointer; border-bottom: 0.5px solid rgba(255,255,255,0.16);">
                            <span>Change Cover</span>
                            <i class="fas fa-image" style="font-size: 14px; color: rgba(255,255,255,0.85);"></i>
                        </div>
                        <div onclick="closeAllPlaylistPopups(); deletePlaylist('${safeName}');" style="padding: 14px 18px; display: flex; align-items: center; justify-content: space-between; color: #ff453a; font-size: 14.5px; font-weight: 600; cursor: pointer;">
                            <span>Delete Playlist</span>
                            <i class="fas fa-trash-alt" style="font-size: 14px;"></i>
                        </div>
                    </div>
                </div>
            </div>

            <input type="file" id="pl-cover-upload" hidden accept="image/*" onchange="uploadPlaylistCover(event, '${safeName}')">

            <!-- SILK SHADER header (Vijay 2026-12-30): animation ke liye square
                 jitni jagah, phir playlist name, play/shuffle, songs -->
            <div class="am-silk-header-space" aria-hidden="true"></div>
            <div style="text-align: center; margin-top: 6px; width: 100%; position:relative; z-index:2;">
                <h1 style="font-size: 28px; font-weight: 800; color: white; margin: 0; letter-spacing: -0.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${playlistName}</h1>
                <p style="color: rgba(255,255,255,0.72); margin-top: 4px; font-size: 14px; font-weight: 500;">Playlist • ${validIndices.length} songs</p>
            </div>

                      <div style="display: flex; align-items: center; justify-content: center; gap: 14px; width: 100%; margin-top: 20px; position:relative; z-index:2;">
                <button onclick="playPlaylistOrder('${safeName}', true)" style="width: 48px; height: 48px; border-radius: 50%; border: none; background: rgba(255,255,255,0.16); backdrop-filter: blur(15px); -webkit-backdrop-filter: blur(15px); color: white; font-size: 17px; display: flex; align-items: center; justify-content: center; cursor: pointer;">
                    <i class="fas fa-random"></i>
                </button>
                <button onclick="playPlaylistOrder('${safeName}', false)" style="flex: 1; max-width: 185px; height: 48px; border-radius: 24px; border: none; background: #ffffff; color: #000000; font-size: 16px; font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; box-shadow: 0 8px 20px rgba(0,0,0,0.25);">
                    <i class="fas fa-play" style="font-size: 14px;"></i> Play
                </button>
                <button id="pl-download-all-btn" onclick="downloadFullPlaylist('${safeName}')" style="width: 48px; height: 48px; border-radius: 50%; border: none; background: rgba(255,255,255,0.16); backdrop-filter: blur(15px); -webkit-backdrop-filter: blur(15px); color: ${validIndices.length > 0 && validIndices.every(i => (userLibrary.downloaded || []).includes(i)) ? '#30d158' : 'white'}; font-size: 17px; display: flex; align-items: center; justify-content: center; cursor: pointer;">
                    <i class="fas ${validIndices.length > 0 && validIndices.every(i => (userLibrary.downloaded || []).includes(i)) ? 'fa-check' : 'fa-arrow-down'}"></i>
                </button>
            </div>
        </div>

        <div id="playlist-internal-songs" class="am-pl-songs-solid" style="padding: 6px 0 170px 0; background: var(--pl-solid, ${_plPal.solid});"></div>
    `;

    /* ALL PLAYLISTS SILK: custom cover ho ya na ho, header silk canvas +
       solid same color hi rahega (adaptive gradient canvas se ladta tha) */
    amApplyPlaylistPageColor(playlistName);
    if (window.__amDockSnapshot) { window.__amDockSnapshot(80); window.__amDockSnapshot(420); } /* DOCK SNAPSHOT LAYER FIX + header canvas first frame ke baad settle refresh */

    const listArea = document.getElementById('playlist-internal-songs');
    if (validIndices.length === 0) {
        listArea.innerHTML = `<p style="text-align:center; padding:40px; color:rgba(255,255,255,0.5);">No songs yet.</p>`;
    } else {
        validIndices.forEach(idx => {
            const song = playlist[idx];
            if (!song) return; 

            const div = document.createElement('div');
            div.className = "song-item";
            div.id = `song-item-${idx}`;
            div.style.cssText = "background: transparent !important; border-bottom: 0.5px solid rgba(255,255,255,0.08); margin: 0 16px; padding: 10px 4px; position: relative;";
            div.innerHTML = `
                <div class="song-info-container" onclick="amPlayLibraryPlaylistTrack('${safeName}', ${idx})" style="cursor: pointer; min-width: 0; flex: 1; background: transparent !important;">
                    <img src="${song.img || defaultImg}" style="border-radius: 6px; width: 48px; height: 48px; flex-shrink: 0;">
                    <div style="min-width: 0; flex: 1;">
                        <h4 class="song-name-text" style="font-size: 15px; margin-bottom: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${song.name || 'Unknown'}</h4>
                        <p style="font-size: 12px; color: rgba(255,255,255,0.65); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${song.artist || 'Unknown'}</p>
                    </div>
                </div>
                <div style="display: flex; align-items: center; gap: 12px; flex-shrink: 0; position: relative;">
                    <div class="status-container"></div>
                    <div class="song-menu-btn" onclick="openPlaylistSongPopup(event, '${safeName}', ${idx})" style="padding: 8px 6px; cursor: pointer;">
                        <i class="fas fa-ellipsis-h" style="color: rgba(255,255,255,0.55); font-size: 14px;"></i>
                    </div>
                </div>`;
            listArea.appendChild(div);
        });
    }
    updatePlayingUI();
}

function togglePlaylistHeaderMenu(e) {
    e.stopPropagation();
    const popup = document.getElementById('playlist-header-popup');
    const existingSongPopup = document.getElementById('playlist-song-floating-popup');
    if (existingSongPopup) existingSongPopup.remove();

    if (!popup) return;

    if (popup.style.display === 'block') {
        popup.style.opacity = '0';
        popup.style.transform = 'scale(0.75) translateY(-8px)';
        setTimeout(() => { popup.style.display = 'none'; }, 220);
    } else {
        popup.style.display = 'block';
        requestAnimationFrame(() => {
            popup.style.opacity = '1';
            popup.style.transform = 'scale(1) translateY(0)';
        });
    }
}

function openPlaylistSongPopup(e, playlistName, songIdx) {
    e.stopPropagation();
    closeAllPlaylistPopups();

    const rect = e.currentTarget.getBoundingClientRect();
    const popup = document.createElement('div');
    popup.id = 'playlist-song-floating-popup';
    popup.onclick = (ev) => ev.stopPropagation();
    popup.style.cssText = `
        position: fixed;
        top: ${Math.min(rect.bottom + 6, window.innerHeight - 130)}px;
        right: 20px;
        width: 205px;
        background: linear-gradient(145deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.06) 100%);
        backdrop-filter: blur(0px) saturate(9%);
        -webkit-backdrop-filter: blur(2px) saturate(9%);
        border: 0.2px solid rgba(255,255,255,0.28);
        border-bottom-color: rgba(255,255,255,0.1);
        border-right-color: rgba(255,255,255,0.1);
        border-radius: 22px;
        box-shadow: 0 20px 45px rgba(0,0,0,0.6), inset 0 1px 1px rgba(255,255,255,0.35);
        z-index: 99999;
        overflow: hidden;
        transform-origin: top right;
        opacity: 0;
        transform: scale(0.75) translateY(-8px);
        transition: transform 0.34s cubic-bezier(0.22, 1.25, 0.36, 1), opacity 0.22s ease;
    `;

    popup.innerHTML = `
        <div id="pl-popup-remove-btn" style="padding: 14px 18px; display: flex; align-items: center; justify-content: space-between; color: #ff453a; font-size: 14.5px; font-weight: 600; cursor: pointer;">
            <span>Remove from Library</span>
            <i class="fas fa-trash-alt" style="font-size: 13.5px;"></i>
        </div>
    `;

    document.body.appendChild(popup);

    requestAnimationFrame(() => {
        popup.style.opacity = '1';
        popup.style.transform = 'scale(1) translateY(0)';
    });

    document.getElementById('pl-popup-remove-btn').onclick = () => {
        closeAllPlaylistPopups();
        confirmRemoveFromPlaylist(null, playlistName, songIdx);
    };
}

function closeAllPlaylistPopups() {
    const headerPopup = document.getElementById('playlist-header-popup');
    if (headerPopup && headerPopup.style.display === 'block') {
        headerPopup.style.opacity = '0';
        headerPopup.style.transform = 'scale(0.75) translateY(-8px)';
        setTimeout(() => { headerPopup.style.display = 'none'; }, 200);
    }
    const songPopup = document.getElementById('playlist-song-floating-popup');
    if (songPopup) {
        songPopup.style.opacity = '0';
        songPopup.style.transform = 'scale(0.75) translateY(-8px)';
        setTimeout(() => { songPopup.remove(); }, 200);
    }
}

document.addEventListener('click', closeAllPlaylistPopups);

/* QUEUE SOURCE: Library playlist ke andar gaana tap = Playlist tab */
function amPlayLibraryPlaylistTrack(playlistName, idx) {
    activeLockedPlaylist = playlistName;
    localStorage.setItem('active_locked_playlist', playlistName);
    isPlaylistShuffled = false;
    if (typeof amSetQueueSource === 'function') amSetQueueSource('playlist', 'Library', playlistName);
    window._straightRowQueue = null;
    window._activeSaavnQueue = null;
    playerQueueMode = 'playlist';
    localStorage.setItem('player_queue_mode', 'playlist');
    if (typeof updatePlayerModeButtonUI === 'function' && typeof findPlayerModeButton === 'function') updatePlayerModeButtonUI(findPlayerModeButton());
    resetPlaylistCycle(true);
    playlistPlayedTracker.add(idx);
    loadSong(idx);
    if (audio) audio.play();
    updatePlayIcons(true);
    if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
}

function playPlaylistOrder(playlistName, shuffle = false) {
    const entries = userLibrary.playlists[playlistName] || [];
    const validIndices = entries.map(e => resolveSongIndex(e)).filter(idx => idx !== -1 && playlist[idx]);
    if (validIndices.length === 0) return;

    activeLockedPlaylist = playlistName;
    localStorage.setItem('active_locked_playlist', playlistName);
    isPlaylistShuffled = !!shuffle;

    // Playlist mode auto-activate karo taaki agle saare gaane isi playlist se aayein
    if (typeof amSetQueueSource === 'function') amSetQueueSource('playlist', 'Library', playlistName);
    window._straightRowQueue = null;
    window._activeSaavnQueue = null;
    playerQueueMode = 'playlist';
    localStorage.setItem('player_queue_mode', 'playlist');
    if (typeof updatePlayerModeButtonUI === 'function' && typeof findPlayerModeButton === 'function') {
        updatePlayerModeButtonUI(findPlayerModeButton());
    }

    const chosenIdx = shuffle
        ? validIndices[Math.floor(Math.random() * validIndices.length)]
        : validIndices[0];

    currentIndex = chosenIdx;
    resetPlaylistCycle(true);

    loadSong(chosenIdx);
    if (audio) audio.play();
    updatePlayIcons(true);
    if (shuffle && typeof showTempMessage === 'function') {
        showTempMessage(` Shuffling ${playlistName} (${validIndices.length} songs)`);
    }
}

let isPlaylistDownloading = false;

async function downloadFullPlaylist(playlistName) {
    if (isPlaylistDownloading) {
        showTempMessage(" Download already in progress...");
        return;
    }

    const entries = userLibrary.playlists[playlistName] || [];
    const validIndices = entries.map(e => resolveSongIndex(e)).filter(idx => idx !== -1 && playlist[idx]);
    if (validIndices.length === 0) {
        showTempMessage("Playlist is empty!");
        return;
    }

    if (!userLibrary.downloaded) userLibrary.downloaded = [];

    const toDownload = validIndices.filter(idx => !userLibrary.downloaded.includes(idx));
    if (toDownload.length === 0) {
        showTempMessage(" All songs already downloaded!");
        return;
    }

    isPlaylistDownloading = true;
    const btn = document.getElementById('pl-download-all-btn');
    if (btn) btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i>`;

    const cache = await caches.open('apple-music-v2');
    let completed = 0;

    for (const idx of toDownload) {
        const song = playlist[idx];
        if (!song) continue;

        try {
            let finalURL;
            const fetchOptions = { method: 'GET', mode: 'cors', cache: 'no-cache' };

            if (song.isDrive && song.driveId) {
                if (!accessToken) continue;
                finalURL = `https://www.googleapis.com/drive/v3/files/${song.driveId}?alt=media`;
                fetchOptions.headers = { 'Authorization': `Bearer ${accessToken}` };
            } else if (song.url.startsWith("http") || song.url.startsWith("music/")) {
                finalURL = song.url;
            } else {
                let b64 = song.url.trim();
                while (b64.length % 4 !== 0) b64 += '=';
                finalURL = atob(b64);
            }

            showTempMessage(` Downloading (${completed + 1}/${toDownload.length}): ${song.name}`);

            const res = await fetch(finalURL, fetchOptions);
            if (!res.ok) continue;

            const blob = await res.blob();
            await cache.put(finalURL, new Response(blob, {
                headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': blob.size.toString() }
            }));
            if (typeof fetchAndSaveLyricsOffline === 'function') {
                await fetchAndSaveLyricsOffline(song.artist, song.name);
            }

            if (!userLibrary.downloaded.includes(idx)) {
                userLibrary.downloaded.push(idx);
            }
            completed++;
        } catch (err) {
            console.warn("Skipped song download:", song.name, err);
        }
    }

    saveLibraryToDisk();
    renderPlaylist();
    isPlaylistDownloading = false;

    if (btn) {
        const allDone = validIndices.every(i => userLibrary.downloaded.includes(i));
        btn.style.color = allDone ? '#30d158' : 'white';
        btn.innerHTML = `<i class="fas ${allDone ? 'fa-check' : 'fa-arrow-down'}"></i>`;
    }

    showTempMessage(` Downloaded ${completed} of ${toDownload.length} songs!`);
}


function updatePlayingUI() {
    document.querySelectorAll('.song-item h4').forEach(h4 => h4.style.color = 'white');
    document.querySelectorAll('.playing-animation').forEach(a => a.remove());

    if (window.__tempPlayingSong) return; // <-- Yeh line add karni hai

    if (typeof currentIndex !== 'number' || currentIndex < 0) return;


    const allItems = document.querySelectorAll('.song-item');
    allItems.forEach((item) => {
        let itemIdx = -1;

        if (item.dataset.songIdx !== undefined) {
            itemIdx = parseInt(item.dataset.songIdx);
        } else {
            const infoContainer = item.querySelector('.song-info-container');
            const onclickAttr = infoContainer ? infoContainer.getAttribute('onclick') : null;
            const match = onclickAttr ? onclickAttr.match(/loadSong\((\d+)\)/) : null;
            if (match) itemIdx = parseInt(match[1]);
        }
        
        if (itemIdx === currentIndex) {
            const title = item.querySelector('h4');
            if (title) title.style.color = '#1DB954';

            const statusContainer = item.querySelector('.status-container') || item.querySelector('div[style*="display: flex"]');
            if (statusContainer) {
                const isPaused = audio ? audio.paused : true;
                if (!statusContainer.querySelector('.playing-animation')) {
                    const animDiv = document.createElement('div');
                    animDiv.className = `playing-animation ${isPaused ? 'paused' : ''}`;
                    animDiv.innerHTML = `<span></span><span></span><span></span>`;
                    statusContainer.prepend(animDiv);
                }
            }
        }
    });
}


function backToLibraryPlaylists() {
    closeAllPlaylistPopups();
    if (typeof amRemovePlaylistCanvas === 'function') amRemovePlaylistCanvas();
    const libScreen = document.getElementById('library-screen');
    if (libScreen) libScreen.style.setProperty('background', '#000000', 'important');

    const libHeader = document.querySelector('#library-screen .playlist-header') || document.querySelector('.library-header');
    if(libHeader) libHeader.style.removeProperty('display');

    const subNavs = document.querySelectorAll('.library-sub-nav');
    subNavs.forEach(nav => nav.style.setProperty('display', 'none', 'important'));
    document.documentElement.style.setProperty('--pl-pl-bg-color', '#000000');
    document.documentElement.style.setProperty('--pl-bg-color', '#000000');
    window.__amLibDetailOpen = false;
    renderLibraryContent('home', {explicit:true}); /* LIBRARY DEMO LOOK: wapas rows + Recently Added */
    if (window.__amDockSnapshot) window.__amDockSnapshot(60); /* DOCK SNAPSHOT LAYER FIX */
}


function confirmRemoveFromPlaylist(e, playlistName, songIdx) {
    if (e) e.stopPropagation();
    if(confirm("Remove this song from " + playlistName + "?")) {
        const songKey = getSongKey(playlist[songIdx]);
        userLibrary.playlists[playlistName] = userLibrary.playlists[playlistName].filter(item => item !== songKey && item !== songIdx);
        saveLibraryToDisk();
        openPlaylistDetail(playlistName);
    }
}


/* ================= STEP 4: CREATE PLAYLIST POPUP LOGIC ================= */

function saveAndCloseModal() {
    const modal = document.getElementById('action-modal');
    if(modal) modal.style.display = 'none';
    currentModalIndex = null;
}

function showNewPlaylistPrompt() {
    const promptModal = document.getElementById('playlist-name-modal');
    if (promptModal) {
        applyPopupLayer(promptModal, window.__actionModalLayer || 'browse', 1);
        promptModal.style.display = 'flex';
        const input = document.getElementById('new-playlist-input');
        if (input) input.focus();
    }
}

function closePlaylistPrompt() {
    const promptModal = document.getElementById('playlist-name-modal');
    if (promptModal) {
        promptModal.style.display = 'none';
        const input = document.getElementById('new-playlist-input');
        if (input) input.value = "";
    }
}

function saveAndCloseModal() {
    const modal = document.getElementById('action-modal');
    if(modal) modal.style.display = 'none';
    currentModalIndex = null;
    currentModalIndices = [];
    if (isMultiSelectMode) exitMultiSelectMode();
}

function showNewPlaylistPrompt() {
    const promptModal = document.getElementById('playlist-name-modal');
    if (promptModal) {
        applyPopupLayer(promptModal, window.__actionModalLayer || 'browse', 1);
        promptModal.style.display = 'flex';
        const input = document.getElementById('new-playlist-input');
        if (input) input.focus();
    }
}

function closePlaylistPrompt() {
    const promptModal = document.getElementById('playlist-name-modal');
    if (promptModal) {
        promptModal.style.display = 'none';
        const input = document.getElementById('new-playlist-input');
        if (input) input.value = "";
    }
}

function confirmCreatePlaylist() {
    const nameInput = document.getElementById('new-playlist-input');
    const name = nameInput.value.trim();

    if (name) {
        if (!userLibrary.playlists[name]) {
            currentModalIndices.forEach(i => amClearTombstoneForSong(playlist[i])); /* NONCLOUD: explicit add */
            const keys = currentModalIndices.map(i => getSongKey(playlist[i])).filter(Boolean);
            userLibrary.playlists[name] = [...new Set(keys)];
            if (userLibrary.deletedPlaylists) delete userLibrary.deletedPlaylists[name]; /* CLOUDFLARE LIBRARY SYNC */
            
            saveLibraryToDisk();
            
            nameInput.value = "";
            document.getElementById('playlist-name-modal').style.display = 'none';
            document.getElementById('action-modal').style.display = 'none';
            
            showTempMessage(` "${name}" created (${keys.length} songs)`);
            if (isMultiSelectMode) exitMultiSelectMode();
            if(typeof renderHomeScreen === "function") renderHomeScreen();
            if(document.getElementById('library-screen').style.display === 'block') {
                renderLibraryContent('playlists');
            }
        } else {
            alert("This playlist name already exists!");
        }
    } else {
        alert("Please enter a playlist name.");
    }
}


async function deletePlaylist(playlistName) {
    if (confirm(`Are you sure you want to delete "${playlistName}"?`)) {
        delete userLibrary.playlists[playlistName];
        if (userLibrary.playlistThumbs && userLibrary.playlistThumbs[playlistName]) {
            delete userLibrary.playlistThumbs[playlistName];
        }
        /* CLOUDFLARE LIBRARY SYNC: deletion tombstone, merge me wapas na aaye */
        if (!userLibrary.deletedPlaylists) userLibrary.deletedPlaylists = {};
        userLibrary.deletedPlaylists[playlistName] = Date.now();
        saveLibraryToDisk(); /* local + Cloudflare (pending/retry ke saath) */
        showTempMessage(` "${playlistName}" permanently deleted!`);

        if (typeof renderHomeScreen === "function") renderHomeScreen();
        backToLibraryPlaylists();
    }
}




/* ================= NAVIGATION & SEARCH ================= */
function switchTab(tabName) {
    closeSearchStack();

    if (typeof closeHomeSaavnPlaylist === 'function') closeHomeSaavnPlaylist();

    document.querySelectorAll('.tab-content').forEach(screen => screen.style.display = 'none');
    document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));

    if (tabName === 'home') {
        document.getElementById('home-screen').style.display = 'block';
        document.getElementById('tab-home').classList.add('active');
    } else if (tabName === 'library') {
        document.getElementById('library-screen').style.display = 'block';
        document.getElementById('tab-library').classList.add('active');
        
                closeAllPlaylistPopups();
        const libScreen = document.getElementById('library-screen');
        if (libScreen) libScreen.style.setProperty('background', '#000000', 'important');

        const libHeader = document.querySelector('#library-screen .playlist-header') || document.querySelector('.library-header');
        if(libHeader) libHeader.style.removeProperty('display'); 
        
        const subNavs = document.querySelectorAll('.library-sub-nav');
        subNavs.forEach(nav => nav.style.setProperty('display', 'none', 'important'));

        document.documentElement.style.setProperty('--pl-bg-color', '#000000');
        if (typeof amRemovePlaylistCanvas === 'function') amRemovePlaylistCanvas();
        window.__amLibDetailOpen = false;

        /* LIBRARY DEMO LOOK: default Library home — nav rows + Recently Added */
        renderLibraryContent('home', {explicit:true});

    } else if (tabName === 'all-songs') {
        /* BROWSE BLANK: khali view, gaane Library > Songs me hi */
        document.getElementById('playlist-screen').style.display = 'block';
        document.getElementById('tab-browse').classList.add('active');
        renderPlaylist();
    }
}

/* ============================================================
    MASTER SEARCH ENGINE: FULL IMMERSIVE & AUTO-KEYBOARD
   ============================================================ */

// 1. OPEN SEARCH: Instant Blackout + Force Keyboard Pop
function openSearchStack() {
    const tabStack = document.getElementById('tab-stack');
    const searchStack = document.getElementById('search-stack');
    const tray = document.getElementById('global-search-results');
    const input = document.getElementById('app-search-input');
    
    //  STEP A: IMMEDIATE FOCUS (Keyboard pop-up ke liye sabse upar)
    if(input) {
        input.focus();
        input.click(); // Mobile browsers ko extra click signal chahiye hota hai
    }

    // STEP B: UI Feedback (Bar ko top par bhejo)
    document.body.classList.add('search-active');
    
    // STEP C: FULL SCREEN BLACKOUT
    if (tray) {
        tray.style.display = 'block';
        tray.style.cssText = `
            display: block !important;
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            right: 0 !important;
            bottom: 0 !important;
            width: 100% !important;
            height: 100% !important;
            box-sizing: border-box !important;
            background: #000000 !important;
            z-index: 19000 !important;
            overflow-y: auto !important;
            -webkit-overflow-scrolling: touch !important;
            padding: 20px 0 90px 0 !important;
        `;

        tray.innerHTML = '<div style="padding:100px 40px; text-align:center; color:#444; font-size:15px; font-weight:500;"> Search for your favorite music...</div>';
    }

    if(tabStack) tabStack.style.display = 'none';
    if(searchStack) {
        searchStack.style.display = 'flex';
        searchStack.style.opacity = '1';
        searchStack.style.zIndex = '11000'; // Bar tray ke upar but player ke niche
    }
    
    searchOpen = true;

    // STEP D: SECOND ATTEMPT FOCUS (Safe for iOS/Android delays)
    setTimeout(() => { 
        if(input) input.focus(); 
    }, 50);
}

// 1. UNIFIED HYBRID SEARCH LOGIC (Cloud + Live JioSaavn 320k + Audius)
let hybridSearchSeq = 0;

window.handleHybridSearch = async function() {
    const dockInp = document.querySelector('.am-search-input');
    const inputEl = document.getElementById('app-search-input');
    const tray = document.getElementById('global-search-results');
    if (!tray) return;

    const rawQuery = ((dockInp && dockInp.value) || (inputEl && inputEl.value) || '').trim();

    const subNavs = document.querySelectorAll('.library-sub-nav');
    const mySeq = ++hybridSearchSeq;
    
    if (!rawQuery || rawQuery.length < 1) {
        renderRecentSearchHistoryTray(tray);
        subNavs.forEach(nav => nav.style.setProperty('display', 'flex', 'important'));
        return;
    }


    document.body.classList.add('search-active');
    ['home-screen', 'playlist-screen', 'library-screen'].forEach(id => {
        const sc = document.getElementById(id);
        if (sc) sc.style.setProperty('visibility', 'hidden', 'important');
    });

    tray.style.cssText = `
        display: block !important;
        position: fixed !important;
        inset: 0 !important;
        width: 100vw !important;
        height: 100dvh !important;
        background: #000000 !important;
        z-index: 19000 !important;
        overflow-y: auto !important;

        padding: 20px 0 90px 0 !important;

    `;


    tray.innerHTML = `
        <div style="padding: 60px 20px 14px 20px;">
            <p style="color: #8e8e93; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 5px;">Search results for</p>
            <h1 style="color: white; font-size: 28px; font-weight: 800; margin: 0; letter-spacing: -1px;">"${rawQuery}"</h1>
        </div>
        <div id="search-artists-container"></div>
        <div id="search-items-container"></div>
        <div id="hybrid-online-container">
            <div style="padding:26px 20px; text-align:center; color:#ff3b30; font-size:13.5px; font-weight:600;">
                <i class="fas fa-spinner fa-spin" style="margin-right:8px;"></i>Searching JioSaavn & Audius...
            </div>
        </div>
    `;

    const resultsContainer = document.getElementById('search-items-container');
    const onlineContainer = document.getElementById('hybrid-online-container');
    /* ARTIST PARTIAL SEARCH FAST: artist profile gaano ke search ka wait
       nahi karegi; 2 akshar se hi alag se fetch + turant render. */
    if (rawQuery.replace(/\s+/g, '').length >= 2) {
        searchArtistsForSearch(rawQuery)
            .then(list => { if (mySeq === hybridSearchSeq) renderSearchArtistRows(list); })
            .catch(() => {});
    }
    subNavs.forEach(nav => nav.style.setProperty('display', 'none', 'important'));

    let seenNames = new Set();
    let localMatchesFound = false;
    let queryLower = rawQuery.toLowerCase();

    // 1. Pehle Tere Local / Playlist / Cloud Gaane Dikhao
    playlist.forEach((song, idx) => {
        if (!song) return;
        if ((song.name && song.name.toLowerCase().includes(queryLower)) ||
            (song.artist && song.artist.toLowerCase().includes(queryLower))) {
            const key = `${song.name.toLowerCase()}__${(song.artist || '').toLowerCase()}`;
            if (!seenNames.has(key)) {
                renderSearchRow(song.name, song.artist || '', song.img || defaultImg, idx, 'library', resultsContainer);
                seenNames.add(key);
                localMatchesFound = true;
            }
        }
    });

    // 2. Live JioSaavn + Audius Search
    if (typeof searchJioSaavnTracks !== 'function') {
        onlineContainer.innerHTML = `<div style="text-align:center; padding:30px 20px; color:#ff453a; font-size:13px;">⚠️ Online search engine not loaded in script.js</div>`;
        return;
    }

    try {

        const isPhraseQuery = rawQuery.trim().split(/\s+/).length >= 2;

        const ytDebouncedPromise = (isPhraseQuery && typeof searchByLyricsOrYouTube === 'function')
            ? new Promise(resolve => setTimeout(resolve, 650)).then(() => {
                if (mySeq !== hybridSearchSeq) return [];
                return searchByLyricsOrYouTube(rawQuery, 5).catch(() => []);
              })
            : Promise.resolve([]);

        const [saavnList, ytLyricsList, audiusList] = await Promise.all([
            searchJioSaavnTracks(rawQuery, 15).catch(() => []),
            ytDebouncedPromise,
            (typeof searchAudiusTracks === 'function' ? searchAudiusTracks(rawQuery, 6).catch(() => []) : [])
        ]);

        if (mySeq !== hybridSearchSeq) return;

        const mergedOnline = new Map();
        ytLyricsList.forEach(tr => mergedOnline.set(tr.url, tr));
        saavnList.forEach((tr, idx) => {
            if (!mergedOnline.has(tr.url)) {
                const yearNum = Number(tr.year) || CURRENT_YEAR;
                const yearBonus = Math.max(0, Math.min(40, (CURRENT_YEAR - yearNum) * 5));
                const score = (isPhraseQuery ? 45 : 120) + Math.log10((tr.playCount || 0) + 1) * 14 + yearBonus - idx * 5;
                mergedOnline.set(tr.url, { ...tr, score });
            }
        });
        audiusList.forEach((tr, idx) => {
            if (!mergedOnline.has(tr.url)) {
                mergedOnline.set(tr.url, { ...tr, score: 20 - idx });
            }
        });

        const seenOnlineTitles = new Set();
        const combinedOnline = Array.from(mergedOnline.values())
            .sort((a, b) => (b.score || 0) - (a.score || 0))
            .filter(t => {
                const cleanKey = (t.name || '')
                    .toLowerCase()
                    .replace(/[\(\[].*?[\)\]]/g, '')
                    .replace(/\b(remix|reprise|lofi|slowed|reverb|unplugged|acoustic|version)\b/g, '')
                    .replace(/\s+/g, ' ')
                    .trim();
                if (seenOnlineTitles.has(cleanKey)) return false;
                seenOnlineTitles.add(cleanKey);
                return true;
            });

        let onlineCount = 0;
        onlineContainer.innerHTML = '';


        combinedOnline.forEach(song => {
            const key = `${song.name.toLowerCase()}__${(song.artist || '').toLowerCase()}`;
            if (!seenNames.has(key)) {
                renderSearchRow(song.name, song.artist, song.img, song, 'cloudinary', onlineContainer);
                seenNames.add(key);
                onlineCount++;
            }
        });

        if (onlineCount === 0) {
            onlineContainer.innerHTML = `
                <div onclick="handleHybridSearch()" style="text-align:center; padding:32px 20px; color:#8e8e93; font-size:13.5px; cursor:pointer;">
                    ${localMatchesFound ? 'No extra online matches found on JioSaavn/Audius • Tap to retry' : `No results found for "${rawQuery}" • Tap to retry`}
                </div>`;
        }
    } catch (err) {
        console.error("Hybrid Search Error:", err);
        if (onlineContainer) {
            onlineContainer.innerHTML = `<div onclick="handleHybridSearch()" style="text-align:center; padding:30px 20px; color:#ff453a; font-size:13.5px; cursor:pointer;">⚠️ Online Search Failed — Tap to Retry</div>`;
        }
    }
};


/* SEARCH ARTIST ENTRY + CLEAN PARTIAL ARTIST SEARCH (Vijay 2026-12-30):
   Diljit matlab Diljit — Feat./&/comma wale composite aur bina-photo
   junk Artists me nahi. 'Yo Yo' / 'Dilj' jaise partial naam se bhi
   sahi singer pehle. Search: CLEAN PARTIAL ARTIST SEARCH */
async function searchArtistsForSearch(query) {
    const mirrors = [
        'https://saavn.sumit.co/api/search/artists',
        'https://jiosavan-api-with-playlist.vercel.app/api/search/artists',
        'https://jiosaavn-api-privatecvc2.vercel.app/search/artists',
        'https://saavn.dev/api/search/artists'
    ];
    const decode = v => { const t = document.createElement('textarea'); t.innerHTML = v || ''; return t.value; };
    const norm = v => decode(String(v || '')).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const q = norm(query);
    if (q.replace(/\s+/g, '').length < 2) return [];
    const qTokens = q.split(' ').filter(Boolean);
    const composite = /(?:,|&|\||\/|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\bwith\b|\band\b)/i;

    function scoreArtist(name) {
        const n = norm(name);
        if (!n) return -1;
        if (n === q) return 100;
        const tokens = n.split(' ').filter(Boolean);
        // Query ke shabd naam ke lagatar shabdon ke prefix hon:
        // 'yo yo' -> Yo Yo Honey Singh, Ne-Yo nahi; 'dilj' -> Diljit.
        for (let start = 0; start + qTokens.length <= tokens.length; start++) {
            if (qTokens.every((qt, i) => tokens[start + i].startsWith(qt))) {
                return (start === 0 ? 90 : 72) - start * 3;
            }
        }
        // Ek shabd query naam ke kisi shabd ka prefix ho ('honey', 'dosan')
        if (qTokens.length === 1 && tokens.some(t => t.startsWith(qTokens[0]))) return 68;
        return -1;
    }
    function cleanList(list) {
        const seen = new Set();
        return (Array.isArray(list) ? list : [])
            .map((a, idx) => {
                const imgs = Array.isArray(a.image) ? a.image : [];
                const best = imgs.find(i => i.quality === '500x500') || imgs.find(i => i.quality === '150x150') || imgs[imgs.length - 1];
                let img = (best?.url || best?.link || '').replace(/^http:\/\//i, 'https://').replace('150x150', '500x500');
                if (/artist-default/i.test(img)) img = '';
                const name = decode(a.name || a.title || '').trim();
                return { id: String(a.id || ''), name, role: decode(a.role || 'Artist'), img, _score: scoreArtist(name), _idx: idx };
            })
            .filter(a => {
                if (!a.name || !a.id || a._score < 0) return false;
                if (composite.test(a.name)) return false; // Diljit Dosanjh Feat. Badshah type nahi
                if (!a.img && norm(a.name) !== q) return false; // bina-photo junk nahi
                const key = norm(a.name);
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            })
            .sort((a, b) => (b._score - a._score) || ((b.img ? 1 : 0) - (a.img ? 1 : 0)) || (a._idx - b._idx))
            .slice(0, 3)
            .map(({ _score, _idx, ...a }) => a);
    }

    // Pehla mirror jo saaf relevant artist de, wahi jeetega. Sirf
    // non-empty list par rukna galat tha — usi se 'Yo Yo' profile gayab hoti thi.
    return await new Promise(resolve => {
        let pending = mirrors.length;
        let done = false;
        mirrors.forEach(async base => {
            try {
                const ctrl = new AbortController();
                const timer = setTimeout(() => ctrl.abort(), 4500);
                const res = await fetch(`${base}?query=${encodeURIComponent(query)}&limit=12`, { signal: ctrl.signal });
                clearTimeout(timer);
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const json = await res.json();
                const cleaned = cleanList(json?.data?.results || json?.results || []);
                if (!done && cleaned.length) { done = true; resolve(cleaned); return; }
            } catch (e) {}
            if (--pending === 0 && !done) resolve([]);
        });
    });
}

function renderSearchArtistRows(artists) {
    const box = document.getElementById('search-artists-container');
    if (!box) return;
    box.innerHTML = '';
    if (!artists || !artists.length) return;
    const head = document.createElement('div');
    head.textContent = 'Artists';
    head.style.cssText = 'color:#fff;font-size:20px;font-weight:800;letter-spacing:-0.4px;padding:6px 20px 8px;';
    box.appendChild(head);
    artists.forEach(a => {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:14px;padding:8px 20px;cursor:pointer;';
        if (a.img) {
            const im = document.createElement('img');
            im.src = a.img;
            im.alt = '';
            im.loading = 'lazy';
            im.style.cssText = 'width:52px;height:52px;border-radius:50%;object-fit:cover;flex-shrink:0;background:#1c1c1e;';
            row.appendChild(im);
        } else {
            const ph = document.createElement('div');
            ph.textContent = (a.name[0] || '?').toUpperCase();
            ph.style.cssText = 'width:52px;height:52px;border-radius:50%;flex-shrink:0;background:#2c2c2e;color:#fff;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:700;';
            row.appendChild(ph);
        }
        const meta = document.createElement('div');
        meta.style.cssText = 'flex:1;min-width:0;';
        const nm = document.createElement('div');
        nm.textContent = a.name;
        nm.style.cssText = 'color:#fff;font-size:15.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        const sub = document.createElement('div');
        sub.textContent = 'Artist' + (a.role && a.role !== 'Artist' ? ' • ' + a.role : '');
        sub.style.cssText = 'color:#8e8e93;font-size:12.5px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        meta.appendChild(nm);
        meta.appendChild(sub);
        row.appendChild(meta);
        const chev = document.createElement('i');
        chev.className = 'fas fa-chevron-right';
        chev.style.cssText = 'color:#636366;font-size:13px;flex-shrink:0;';
        row.appendChild(chev);
        row.onclick = () => launchArtistOverlay(a.name, a.id);
        box.appendChild(row);
    });
    const songsHead = document.createElement('div');
    songsHead.textContent = 'Songs';
    songsHead.style.cssText = 'color:#fff;font-size:20px;font-weight:800;letter-spacing:-0.4px;padding:16px 20px 8px;';
    box.appendChild(songsHead);
}

// 2. SEARCH ROW RENDERER
function renderSearchRow(title, artist, img, data, type, target) {
    const div = document.createElement('div');
    div.className = 'song-item'; 
    div.style.cssText = "display: flex; align-items: center; justify-content: space-between; padding: 8px 16px; width: 100%; box-sizing: border-box;";
    

    let action;
    if (type === 'cloudinary') {
        action = `playFromSearch(() => playSelectedCloudSong(${JSON.stringify(data).replace(/"/g, '&quot;')}, { noMaximize: true }))`;
    } else if (type === 'drive') {
        action = `playFromSearch(() => fetchMusicMeta('${data}', '${title.replace(/'/g, "\\'")}'))`;
    } else {
        action = `playFromSearch(() => { addSongToSearchHistory(playlist[${data}]); loadSong(${data}); /* NO MAXIMIZE ANYWHERE: search tap bhi mini me */ })`;
    }



    div.innerHTML = `
        <div class="song-info-container" onclick="${action}" style="display: flex !important; align-items: center !important; flex: 1 !important; padding: 0px 10px !important; cursor: pointer; min-width: 0;">
            <img src="${img}" style="width: 48px !important; height: 48px !important; border-radius: 6px !important; object-fit: cover !important; flex-shrink: 0 !important;">
            <div style="margin-left: 14px !important; display: flex !important; flex-direction: column !important; justify-content: center !important; overflow: hidden !important; flex: 1 !important; min-width: 0;">
                <h4 style="font-size: 15px !important; margin: 0 !important; color: white !important; white-space: nowrap !important; text-overflow: ellipsis !important; overflow: hidden !important; font-weight: 500 !important; line-height: 1.2 !important;">${title}</h4>
                <p style="font-size: 12px !important; margin: 3px 0 0 !important; color: #8e8e93 !important; white-space: nowrap !important; text-overflow: ellipsis !important; overflow: hidden !important;">${artist}</p>
            </div>
        </div>

        <div class="song-menu-btn" style="padding: 10px 16px !important; display: flex !important; align-items: center !important; cursor: pointer; flex-shrink: 0;">
            <i class="fas fa-ellipsis-v" style="color: #8e8e93 !important; font-size: 14px !important;"></i>
        </div>
    `;

    const menuBtn = div.querySelector('.song-menu-btn');
    menuBtn.onclick = (e) => {
        e.stopPropagation();
        let realIndex = -1;

        if (type === 'cloudinary') {
            realIndex = playlist.findIndex(p => p && p.url === data.url);
            if (realIndex === -1) {
                playlist.push(data);
                realIndex = playlist.length - 1;
                savePlaylistToDisk();
                renderPlaylist();
            }
        } else if (type === 'drive') {
            realIndex = playlist.findIndex(p => p && p.driveId === data);
            if (realIndex === -1) {
                playlist.push({
                    name: title,
                    artist: artist || "Google Drive",
                    url: "",
                    img: img || defaultImg,
                    isDrive: true,
                    driveId: data
                });
                realIndex = playlist.length - 1;
                savePlaylistToDisk();
                renderPlaylist();
            }
        } else {
            realIndex = data;
        }

        openSongMenu(e, realIndex);
    };

    target.appendChild(div);
}


// 3. CLOUD PLAYBACK EXECUTION (No auto-add to Library!)
window.__tempPlayingSong = null;

function playSelectedCloudSong(song, opts) { /* MINI NEXT NO MAXIMIZE: opts.noMaximize = queue advance (next/prev/auto), player band hai to band hi rahe */
    if (typeof addSongToSearchHistory === 'function') addSongToSearchHistory(song);
    const existingIndex = playlist.findIndex(p => p && p.url === song.url);

    if (existingIndex !== -1) {
        window.__tempPlayingSong = null;
        currentIndex = existingIndex;
        loadSong(currentIndex);
    } else {
        // Play temporarily WITHOUT adding to playlist/library
        window.__tempPlayingSong = song;
        playTemporaryOutsideSong(song);
    }

    /* NO MAXIMIZE ANYWHERE: opts.explicitTap bhi ab maximize nahi karega, gaana mini me chalega */
    
    const tray = document.getElementById('global-search-results');
    if (tray) tray.style.display = 'none';
}

function playTemporaryOutsideSong(s) {
    if (!s || !audio) return;

    audio.pause();
    /* SOUND 3RD SONG FIX: src='' nahi (ctx interrupt), ensureAudible har track */
    if (window.__amSound && window.__amSound.ensureAudible) window.__amSound.ensureAudible();
    if (typeof updatePlayIcons === 'function') updatePlayIcons(false);

    document.getElementById('player-title').innerText = s.name;
    document.getElementById('player-artist').innerText = s.artist;
    document.getElementById('mini-title').innerText = s.name;
    document.getElementById('mini-artist').innerText = s.artist;
    if (typeof applyPlayerMarquee === 'function') setTimeout(applyPlayerMarquee, 120);

    const finalImg = s.img || defaultImg;
    if (mainImg) mainImg.src = finalImg;
    const miniImg = document.getElementById('mini-img');
    if (miniImg) miniImg.src = finalImg;

    if (typeof updatePlayerAdaptiveColor === 'function') updatePlayerAdaptiveColor(finalImg);
    if (typeof fetchSyncedLyrics === 'function') fetchSyncedLyrics(s.artist, s.name);
    if (typeof updateYtCanvas === 'function') updateYtCanvas(s);
    if (typeof updateMediaSession === 'function') updateMediaSession(s);

    const mini = document.getElementById('mini-player');
    if (mini) {
        const __pOpen = playerScreen && playerScreen.style.display !== 'none' && !playerScreen.classList.contains('minimized');
        mini.classList.toggle('hidden', !!__pOpen);
        mini.style.display = 'flex';
        mini.style.opacity = '1';
    }

        // Set the + button state (white '+' since it's NOT in library yet)
    if (typeof updatePlayerPlusButton === 'function') updatePlayerPlusButton(s);

        if (playWithNativeMix(s.url, 10.0, 10.0)) {

    if (audio) {
        audio.pause();
        audio.src = '';
    }
    if (typeof updatePlayIcons === 'function') updatePlayIcons(true);
} else {
    audio.src = s.url;
    audio.load();
    audio.play()
        .then(() => { if (typeof updatePlayIcons === 'function') updatePlayIcons(true); })
        .catch(() => { if (typeof updatePlayIcons === 'function') updatePlayIcons(false); });
}



    //  Turant naye gaane ke liye Smart Queue refresh start karo!
    if (typeof playerQueueMode !== 'undefined' && playerQueueMode === 'smart') {
        if (window.__playingFromSmartQueue) {
            window.__playingFromSmartQueue = false;
            window.__smartQueueLocked = true;
            if (ytUpNextQueue.length <= 5) {
                const lastInQueue = ytUpNextQueue[ytUpNextQueue.length - 1];
                const seedTrack = lastInQueue
                    ? { name: lastInQueue.title, artist: lastInQueue.artist || s.artist, saavnId: lastInQueue.resolvedTrack?.saavnId }
                    : s;
                fetchYouTubeBrainSuggestions(seedTrack, true);
            }
        } else {
            window.__smartQueueLocked = false;
            ytUpNextQueue = [];
            saveLockedSmartQueue();
            fetchYouTubeBrainSuggestions(s, false);
        }
        if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
    }

    audio.onended = () => nextSong();
}


// 4. KEYBOARD DISMISS ON ENTER
function finishSearch() {
    const sStack = document.getElementById('search-stack');
    const tStack = document.getElementById('tab-stack');
    const input = document.getElementById('app-search-input');

    if (input) input.blur();

    document.body.classList.remove('search-active');
    if (sStack) sStack.style.display = 'none';
    if (tStack) tStack.style.display = 'flex';

    searchOpen = false;
}

// 4. CLOSE SEARCH: Everything reset to normal (Exit Search)
function closeSearchStack() {
    const sStack = document.getElementById('search-stack');
    const tStack = document.getElementById('tab-stack');
    const tray = document.getElementById('global-search-results');
    const input = document.getElementById('app-search-input');

    document.body.classList.remove('search-active');
    if (sStack) sStack.style.display = 'none';
    if (tStack) tStack.style.display = 'flex';
    
    if (tray) {
        tray.style.display = 'none';
        tray.innerHTML = ''; 
    }

    if (input) input.value = '';
    searchOpen = false;
}

// 5. EVENT LISTENERS
document.getElementById('app-search-input').addEventListener('input', handleHybridSearch);
document.getElementById('app-search-input').addEventListener('keypress', function (e) {
    if (e.key === 'Enter') {
        finishSearch(); // Bar Vanish & Keyboard Hide
    }
});




/* ================= FEATURE: CLICK ANYWHERE TO CLOSE ================= */
document.addEventListener('click', (e) => {
    // 1. Search Stack Logic
    const searchStack = document.getElementById('search-stack');
    const searchTrigger = document.querySelector('.nav-item i.fa-search')?.parentElement; 
    
    if (searchOpen && searchStack && !searchStack.contains(e.target) && !searchTrigger?.contains(e.target)) {
        closeSearchStack();
    }

    // 2. Song Options Menu Logic
    const songMenu = document.getElementById('song-options-menu');
    const menuBtn = e.target.closest('.song-menu-btn'); // Check agar menu button par click kiya hai
    
    if (songMenu && songMenu.style.display === 'block' && !songMenu.contains(e.target) && !menuBtn) {
        songMenu.style.display = 'none';
    }

    // 3. Side Menu Logic
    const sideMenu = document.getElementById('side-menu');
    const menuTrigger = document.querySelector('.fa-bars')?.parentElement;
    
    if (sideMenu && sideMenu.style.display === 'block' && !sideMenu.contains(e.target) && !menuTrigger?.contains(e.target)) {
        sideMenu.style.display = 'none';
    }
});


/* ================= FEATURE: BACKGROUND DOWNLOAD ================= */
/* ================= FEATURE: BACKGROUND DOWNLOAD ================= */
/* ================= COMPLETE UPGRADED DOWNLOAD BLOCK ================= */
/* ================= FULL UPDATED DOWNLOAD /* ================= FEATURE: BACKGROUND DOWNLOAD (FIXED) ================= */
/* ================= COMPLETE UPGRADED DOWNLOAD BLOCK (DRIVE + LOCAL) ================= */
async function handleDownload() {
    // 🟢 SMART INDEX PICKER
    let activeIndex = (selectedMenuIndex !== null) ? selectedMenuIndex : currentMenuIndex;

    if (activeIndex === null || activeIndex === undefined) {
        showTempMessage(" Please select a song first!");
        return;
    }

    const song = playlist[activeIndex];
    if (!song) return;

    if (!userLibrary.downloaded) { userLibrary.downloaded = []; }

    let finalURL;
    // 🟢 STEP 1: URL RESOLVER (GitHub & Drive Fix)
    try {
        if (song.isDrive && song.driveId) {
            // Drive API v3 download link
            finalURL = `https://www.googleapis.com/drive/v3/files/${song.driveId}?alt=media`;
        } else if (song.url.startsWith("http") || song.url.startsWith("music/")) {
            finalURL = song.url; 
        } else {
            let base64String = song.url.trim();
            while (base64String.length % 4 !== 0) { base64String += '='; }
            finalURL = atob(base64String); 
        }
    } catch (e) {
        showTempMessage("Invalid Song URL!");
        return;
    }

    const progressContainer = document.getElementById('download-progress-container');
    const progressBar = document.getElementById('download-progress-bar');
    
    if (progressContainer) progressContainer.style.display = 'block';
    showTempMessage(" Downloading: " + song.name);

    try {
        // 🟢 STEP 2: SECURE FETCH
        const fetchOptions = { 
            method: 'GET',
            mode: 'cors',
            cache: 'no-cache'
        };

        // Agar Drive ka gaana hai toh Access Token lagana zaroori hai
        if (song.isDrive) {
            if (!accessToken) {
                showTempMessage("Login required for Drive download");
                handleAuthClick();
                return;
            }
            fetchOptions.headers = { 'Authorization': `Bearer ${accessToken}` };
        }

        const response = await fetch(finalURL, fetchOptions);
        
        // Agar 401 error aaye (Token expired)
        if (response.status === 401) {
            accessToken = null;
            handleAuthClick();
            return;
        }

        if (!response.ok) throw new Error("Network response was not ok");

        const reader = response.body.getReader();
        const contentLength = +response.headers.get('Content-Length'); 
        
        let receivedLength = 0; 
        let chunks = []; 

        // 🟢 STEP 3: STREAMING PROGRESS
        while(true) {
            const {done, value} = await reader.read();
            if (done) break;
            chunks.push(value);
            receivedLength += value.length;
            
            if (contentLength && progressBar) {
                let progress = (receivedLength / contentLength) * 100;
                progressBar.style.width = progress + "%";
            }
        }

        // 🟢 STEP 4: PERMANENT OFFLINE STORAGE (Cache API)
        const blob = new Blob(chunks, { type: 'audio/mpeg' }); 
        const cache = await caches.open('apple-music-v2');
        
        // Hum URL ko hi key banate hain taaki offline playback ise dhoond sake
        await cache.put(finalURL, new Response(blob, {
            headers: { 
                'Content-Type': 'audio/mpeg',
                'Content-Length': blob.size.toString()
            }
        }));

        // Library update
                // Library update
        if (!userLibrary.downloaded.includes(activeIndex)) {
            userLibrary.downloaded.push(activeIndex);
            saveLibraryToDisk();
        }

        if (typeof fetchAndSaveLyricsOffline === 'function') {
            await fetchAndSaveLyricsOffline(song.artist, song.name);
        }

        showTempMessage(" Saved Offline: " + song.name);
        renderPlaylist();

    } catch (err) {
        console.error("Download failed:", err);
        showTempMessage("Download failed! Check connection.");
    } finally {
        setTimeout(() => { 
            if (progressContainer) progressContainer.style.display = 'none'; 
            if (progressBar) progressBar.style.width = "0%";
        }, 800);
        
        const menu = document.getElementById('song-options-menu');
        if (menu) menu.style.display = 'none';
        selectedMenuIndex = null;
    }
}




/* ================= TEMP MESSAGE HELPER ================= */
function showTempMessage(msg) {
    let div = document.getElementById('temp-msg');
    if (!div) {
        div = document.createElement('div');
        div.id = 'temp-msg';
        document.body.appendChild(div);
    }
    div.style.cssText = `
        position: fixed;
        top: calc(env(safe-area-inset-top, 16px) + 54px);
        left: 50%;
        transform: translateX(-50%);
        background: rgba(28, 28, 30, 0.92);
        backdrop-filter: blur(18px);
        -webkit-backdrop-filter: blur(18px);
        border: 1px solid rgba(255, 255, 255, 0.2);
        color: #ffffff;
        padding: 11px 22px;
        border-radius: 999px;
        font-size: 14px;
        font-weight: 600;
        z-index: 2147483647;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55);
        pointer-events: none;
        opacity: 1;
        transition: opacity 0.3s ease;
    `;
    div.innerText = msg;

    clearTimeout(window.__tempMsgTimer);
    window.__tempMsgTimer = setTimeout(() => {
        div.style.opacity = '0';
    }, 2200);
}

/* ================= DOWNLOADED SONGS RENDER FIXED ================= */
/*/* ================= FEATURE: DOWNLOADED SONGS SCANNER ================= */
function renderDownloadedSongs() {
    const container = document.getElementById('library-content-area');
    if (!container) return;
    container.innerHTML = "";

    if (!userLibrary.downloaded || userLibrary.downloaded.length === 0) {
        container.innerHTML = `<div style="text-align:center; padding:40px; color:#666;"><p>No downloads</p></div>`;
        return;
    }

    userLibrary.downloaded.forEach(index => {
        const song = playlist[index];
        if (!song) return;
        const div = document.createElement('div');
        div.className = "song-item";
        // 🟢 Yahan status-container add kiya hai animation ke liye
        div.innerHTML = `
            <div class="song-info-container" onclick="loadSong(${index});">
                <img src="${song.img || defaultImg}">
                <div><h4>${song.name}</h4><p>${song.artist}</p></div>
            </div>
            <div class="status-container" style="display: flex; align-items: center; padding-right: 15px;"></div>`;
        container.appendChild(div);
    });
    updatePlayingUI(); // 🟢 Sync status immediately
}






/* ================= LIBRARY VIEW RENDERING ================= */
/* ===== LIBRARY DEMO LOOK (Gemini demo v2 port, Vijay 2026-12-30) =====
   Search: LIBRARY DEMO LOOK
   Sirf Library tab ka UI layer: black bg, Library 34px/800, red Edit,
   nav rows (Playlists/Artists/Albums/Songs/Downloaded, red SVG icons,
   0.5px dividers, chevrons) + Recently Added 2-col silk cards.
   Data/functions/routes purane wale hi: openPlaylistDetail (animation
   header + blend + solid), renderDownloadedSongs, renderSongList,
   openArtistProfile overlay. Demo ka dummy data/mini-player/tab-bar NAHI liya.
   Tuning: rang/size style.css me search LIBRARY DEMO LOOK. */
let _amLibView = 'home';
let _amLibEditMode = false;
const AM_LIB_ICONS = {
    playlists: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h12M3 11h12M3 16h7"/><path d="M18 16.5V8l3-1"/><circle cx="16.2" cy="17.2" r="1.8" fill="currentColor" stroke="none"/></svg>',
    artists: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v1a7 7 0 0 1-14 0v-1"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="8.5" y1="22" x2="15.5" y2="22"/></svg>',
    albums: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M6 2.5h12"/><circle cx="12" cy="13" r="3.5"/></svg>',
    songs: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>',
    down: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v7.5"/><path d="M8.5 11.8 12 15.3l3.5-3.5"/></svg>'
};
function amLibEsc(t){ return (typeof amGradEscape === 'function') ? amGradEscape(t) : String(t == null ? '' : t); }
function amLibJsStr(t){ return String(t == null ? '' : t).replace(/\\/g, '\\\\').replace(/'/g, "\\'"); }
/* Library ke saare gaane (songs + favourites + playlists + downloaded), dedupe */
function amLibAllIndices(){
    const seen = new Set(); const out = [];
    const push = (entries) => (entries || []).forEach(e => {
        const i = resolveSongIndex(e);
        if (i !== -1 && playlist[i] && !amIsBlockedCloudSong(playlist[i]) && !seen.has(i)) { seen.add(i); out.push(i); }
    });
    push(userLibrary.songs); push(userLibrary.favourites);
    Object.values(userLibrary.playlists || {}).forEach(push);
    push(userLibrary.downloaded);
    return out;
}
function amLibPlaylistSub(name){
    const idxs = (userLibrary.playlists[name] || []).map(e => resolveSongIndex(e)).filter(i => i !== -1 && playlist[i]);
    const artists = [...new Set(idxs.map(i => (playlist[i].artist || '').split(',')[0].trim()).filter(Boolean))].slice(0, 2);
    return idxs.length + (idxs.length === 1 ? ' song' : ' songs') + (artists.length ? ' • ' + artists.join(', ') : '');
}
/* Recently Added / Playlists card: custom cover ho to wahi photo,
   warna existing silk variant animation (shared WebGL, caps wahi) */
function amLibPlaylistCardHTML(name){
    const custom = userLibrary.playlistThumbs && userLibrary.playlistThumbs[name];
    const cover = custom
        ? `<img class="am-lib-card-img" src="${amLibEsc(custom)}" alt="">`
        : amGradientCoverHTML(name, name, 'width:100%;height:100%;', 19);
    const del = _amLibEditMode
        ? `<button class="am-lib-del" aria-label="Delete playlist" onclick="event.stopPropagation(); deletePlaylist('${amLibJsStr(name)}')">−</button>` : '';
    return `<div class="am-lib-card" onclick="openPlaylistDetail('${amLibJsStr(name)}')">
        <div class="am-lib-card-cover">${cover}${del}</div>
        <div class="am-lib-card-title">${amLibEsc(name)}</div>
        <div class="am-lib-card-sub">${amLibEsc(amLibPlaylistSub(name))}</div>
    </div>`;
}
function amLibToggleEdit(){
    _amLibEditMode = !_amLibEditMode;
    const btn = document.getElementById('am-lib-edit-btn');
    if (btn) btn.textContent = _amLibEditMode ? 'Done' : 'Edit';
    if (_amLibView === 'home' || _amLibView === 'playlists') renderLibraryContent(_amLibView, {explicit:true});
}
function amLibSectionHeaderHTML(title){
    return `<div class="am-lib-sec-head">
        <button class="am-lib-back" onclick="renderLibraryContent('home',{explicit:true})">‹ Library</button>
        <h2 class="am-lib-sec-title">${amLibEsc(title)}</h2>
    </div>`;
}
/* RECENTLY ADDED SONGS (Vijay 2026-12-30): ab se JioSaavn ka jo gana
   add-to-library hoga, wo yahan stamp hoke Library > Recently Added me
   niche dikhega. Purane/Cloudinary gaane isme nahi aate — woh Songs me
   pade rahenge. Search: RECENTLY ADDED SONGS */
function amIsJioSaavnSong(song){
    return !!(song && !song.isCloudinary && (song.saavnId || song.isHybrid ||
        (song.url && /saavncdn\.com/i.test(song.url))));
}
function amMarkRecentlyAdded(song){
    if (!amIsJioSaavnSong(song)) return;
    amClearTombstoneForSong(song); /* NONCLOUD: naya add tombstone se bahar */
    const key = getSongKey(song); if (!key) return;
    song.addedAt = Date.now();
    if (!Array.isArray(userLibrary.recentlyAdded)) userLibrary.recentlyAdded = [];
    userLibrary.recentlyAdded = userLibrary.recentlyAdded.filter(e => e && e.key !== key);
    userLibrary.recentlyAdded.unshift({ key, addedAt: song.addedAt,
        name: song.name || '', artist: song.artist || '', img: song.img || '',
        url: song.url || '', saavnId: song.saavnId || '', isHybrid: !!song.isHybrid });
    userLibrary.recentlyAdded = userLibrary.recentlyAdded.slice(0, 50);
}
function amUnmarkRecentlyAdded(song){
    const key = song && getSongKey(song); if (!key || !Array.isArray(userLibrary.recentlyAdded)) return;
    userLibrary.recentlyAdded = userLibrary.recentlyAdded.filter(e => e && e.key !== key);
}
function amPlayRecentlyAdded(n){
    const e = (window.__amRecentSorted || userLibrary.recentlyAdded || [])[n]; if (!e) return;
    const idx = resolveSongIndex(e.key);
    if (idx !== -1 && playlist[idx]) { loadSong(idx); return; }
    /* Playlist me na ho (dusra device) to entry se hi chala do */
    playlist.unshift({ name:e.name, artist:e.artist, img:e.img, url:e.url,
        saavnId:e.saavnId, isHybrid:e.isHybrid, addedAt:e.addedAt });
    savePlaylistToDisk(); loadSong(0);
}
/* RECENTLY ADDED SQUARE CARD (Vijay 2026-12-31): single song row me
   nahi, playlist jaisa pura square cover card dikhega */
function amRecentSongsHTML(){
    const list = (Array.isArray(userLibrary.recentlyAdded) ? userLibrary.recentlyAdded : [])
        .slice().sort((a,b)=>(b.addedAt||0)-(a.addedAt||0)).slice(0,12);
    window.__amRecentSorted = list;
    if (!list.length) return '';
    return list.map((e,n) => `
        <div class="am-lib-card am-lib-recent-song-card" onclick="amPlayRecentlyAdded(${n})">
            <div class="am-lib-card-cover"><img class="am-lib-card-img" src="${amLibEsc(e.img || defaultImg)}" alt=""></div>
            <div class="am-lib-card-title">${amLibEsc(e.name)}</div>
            <div class="am-lib-card-sub">${amLibEsc(e.artist)}</div>
        </div>`).join('');
}
function amLibHomeHTML(){
    const rows = [
        ['playlists', 'Playlists'], ['artists', 'Artists'], ['albums', 'Albums'],
        ['all', 'Songs'], ['down', 'Downloaded']
    ].map(([view, label]) => `<div class="am-lib-row" onclick="switchLibraryView('${view}')">
            <span class="am-lib-row-left"><span class="am-lib-icon">${AM_LIB_ICONS[view === 'all' ? 'songs' : view]}</span><span class="am-lib-row-label">${label}</span></span>
            <span class="am-lib-chevron">›</span>
        </div>`).join('');
    const names = Object.keys(userLibrary.playlists || {});
    const recent = names.slice(-8).reverse(); /* sabse nayi playlists pehle */
    const songCards = amRecentSongsHTML(); /* RECENTLY ADDED SQUARE CARD */
    const grid = (recent.length || songCards)
        ? `<div class="am-lib-grid">${songCards}${recent.map(amLibPlaylistCardHTML).join('')}</div>`
        : `<div class="am-lib-empty"><p>No playlists yet</p>
             <button class="am-lib-new-btn" onclick="showNewPlaylistPrompt()">New Playlist</button></div>`;
    const editBar = _amLibEditMode
        ? `<button class="am-lib-new-btn am-lib-edit-new" onclick="showNewPlaylistPrompt()">+ New Playlist</button>` : '';
    /* div, nav nahi: generic 'nav{display:none!important}' rules (style.css
       purana bottom-nav rule + liquid-glass injected CSS) nav ko chhupa dete the */
    return `<div class="am-lib-rows">${rows}</div>${editBar}
        <h2 class="am-lib-recent-title">Recently Added</h2>${grid}`;
}
function amLibArtistsHTML(){
    const map = new Map();
    amLibAllIndices().forEach(i => {
        const raw = (playlist[i].artist || '').trim(); if (!raw) return;
        const name = raw.split(',')[0].trim();
        if (!map.has(name)) map.set(name, { count: 0, img: playlist[i].img || defaultImg });
        map.get(name).count++;
    });
    const list = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    if (!list.length) return `<p class="am-lib-empty-text">No artists yet.</p>`;
    return list.map(([name, info]) => `<div class="am-lib-list-row" onclick="openArtistProfile('${amLibJsStr(name)}')">
            <img class="am-lib-artist-img" src="${amLibEsc(info.img)}" alt="">
            <span class="am-lib-list-main"><span class="am-lib-list-title">${amLibEsc(name)}</span>
            <span class="am-lib-list-sub">${info.count} ${info.count === 1 ? 'song' : 'songs'}</span></span>
            <span class="am-lib-chevron">›</span>
        </div>`).join('');
}
function amLibAlbumsHTML(){
    /* Album field app me hai nahi — same cover wale gaane = ek album,
       naam song.album ho to wahi, warna artist. Tap = us album ke gaane. */
    const map = new Map();
    amLibAllIndices().forEach(i => {
        const song = playlist[i];
        const key = song.album || song.img || ('song-' + i);
        if (!map.has(key)) map.set(key, { title: song.album || (song.artist || 'Unknown').split(',')[0].trim(), artist: song.artist || '', img: song.img || defaultImg, idxs: [] });
        map.get(key).idxs.push(i);
    });
    const list = [...map.values()].sort((a, b) => a.title.localeCompare(b.title));
    if (!list.length) return `<p class="am-lib-empty-text">No albums yet.</p>`;
    window.__amLibAlbums = list;
    return `<div class="am-lib-grid">${list.map((al, n) => `<div class="am-lib-card" onclick="amLibOpenAlbum(${n})">
            <div class="am-lib-card-cover"><img class="am-lib-card-img" src="${amLibEsc(al.img)}" alt=""></div>
            <div class="am-lib-card-title">${amLibEsc(al.title)}</div>
            <div class="am-lib-card-sub">${amLibEsc(al.artist)} • ${al.idxs.length} ${al.idxs.length === 1 ? 'song' : 'songs'}</div>
        </div>`).join('')}</div>`;
}
function amLibOpenAlbum(n){
    const al = (window.__amLibAlbums || [])[n]; if (!al) return;
    const container = document.getElementById('library-content-area'); if (!container) return;
    _amLibView = 'albums';
    /* ALL PLAYLISTS SILK (Vijay 2026-12-31): album ke andar bhi wahi
       silk gradient header, blend se solid same color gaano ke peeche */
    const _albPal = amGradientPalette(al.title);
    const libScreen = document.getElementById('library-screen');
    if (libScreen) { libScreen.classList.add('am-canvas-page'); libScreen.style.setProperty('background', _albPal.solid, 'important'); }
    document.documentElement.style.setProperty('--pl-solid', _albPal.solid);
    container.innerHTML = `<div class="playlist-detail-header am-pl-anim-header" style="display:flex;flex-direction:column;align-items:center;padding:14px 20px 26px;background:${_albPal.solid};position:relative;--pl-solid:${_albPal.solid}">
        ${amPlaylistHeaderAnimHTML(al.title)}
        <div style="display:flex;width:100%;position:relative;z-index:2">
            <button class="am-lib-back" onclick="renderLibraryContent('home',{explicit:true})" style="color:#fff">‹ Library</button>
        </div>
        <div class="am-silk-header-space" aria-hidden="true"></div>
        <div style="text-align:center;margin-top:6px;width:100%;position:relative;z-index:2">
            <h1 style="font-size:28px;font-weight:800;color:#fff;margin:0;letter-spacing:-.5px">${amLibEsc(al.title)}</h1>
            <p style="color:rgba(255,255,255,.72);margin-top:4px;font-size:14px;font-weight:500">Album • ${(al.idxs||[]).length} songs</p>
        </div>
    </div>`;
    const holder = document.createElement('div');
    holder.className = 'am-pl-songs-solid';
    holder.style.cssText = `background:${_albPal.solid};padding-bottom:170px`;
    container.appendChild(holder);
    renderSongList(al.idxs, holder, 'No songs.');
    if (typeof amCanvasCoversScan === 'function') amCanvasCoversScan();
    if (window.__amDockSnapshot) { window.__amDockSnapshot(80); window.__amDockSnapshot(420); }
}

function switchLibraryView(view) {
    renderLibraryContent(view, {explicit:true});
}

/* BROWSE BLANK + NONCLOUD CLEANUP: Library > Songs = Cloudinary gaane
   (playlist order) + library lists (songs/favourites/playlists/downloaded)
   + Recently Added ke explicit future adds. Temp/menu ke liye playlist me
   ghusa gaana yahan nahi dikhega jab tak explicit add na ho. */
function amLibrarySongEntries() {
    const seen = new Set();
    const out = [];
    const pushIdx = (idx) => {
        if (idx !== -1 && playlist[idx] && !amIsBlockedCloudSong(playlist[idx]) && !seen.has(idx)) { seen.add(idx); out.push(idx); }
    };
    (playlist || []).forEach((song, idx) => { if (amIsCloudinarySong(song)) pushIdx(idx); });
    if (typeof amLibAllIndices === 'function') amLibAllIndices().forEach(pushIdx);
    ((userLibrary && userLibrary.recentlyAdded) || []).forEach(e => pushIdx(resolveSongIndex(e && e.key)));
    return out;
}

function renderLibraryContent(view = 'home', opts = {}) {
    const container = document.getElementById('library-content-area');
    if (!container) return;
    /* Playlist detail khula ho to background refresh use na kuchle */
    if (window.__amLibDetailOpen && !opts.explicit) return;
    /* Purane refresh calls renderLibraryContent('playlists') bhejte hain —
       user Library home par ho to home hi refresh karo, page na badlo */
    if (view === 'playlists' && !opts.explicit && _amLibView === 'home') view = 'home';
    _amLibView = view;
    container.innerHTML = "";
    container.classList.remove('grid-view');
    container.style.removeProperty('align-content');
    container.style.removeProperty('grid-auto-rows');
    container.style.removeProperty('row-gap');
    container.style.removeProperty('background');
    const libScreen = document.getElementById('library-screen');
    if (libScreen) { libScreen.classList.remove('am-canvas-page'); libScreen.style.setProperty('background', '#000000', 'important'); }
    const libHeader = document.querySelector('#library-screen .playlist-header');
    if (libHeader) libHeader.style.display = (view === 'home') ? '' : 'none';
    const editBtn = document.getElementById('am-lib-edit-btn');
    if (editBtn) editBtn.textContent = _amLibEditMode ? 'Done' : 'Edit';

    if (view === 'home') {
        container.innerHTML = amLibHomeHTML();
        if (typeof amCanvasCoversScan === 'function') amCanvasCoversScan();
    }
    else if (view === 'playlists') {
        const names = Object.keys(userLibrary.playlists || {});
        container.innerHTML = amLibSectionHeaderHTML('Playlists')
            + (names.length
                ? `<div class="am-lib-grid">${names.map(amLibPlaylistCardHTML).join('')}</div>`
                : `<div class="am-lib-empty"><p>No playlists yet</p><button class="am-lib-new-btn" onclick="showNewPlaylistPrompt()">New Playlist</button></div>`);
        if (typeof amCanvasCoversScan === 'function') amCanvasCoversScan();
    }
    else if (view === 'artists') {
        container.innerHTML = amLibSectionHeaderHTML('Artists') + `<div class="am-lib-list">${amLibArtistsHTML()}</div>`;
    }
    else if (view === 'albums') {
        container.innerHTML = amLibSectionHeaderHTML('Albums') + amLibAlbumsHTML();
    }
    else if (view === 'down') {
        renderDownloadedSongs();
        container.insertAdjacentHTML('afterbegin', amLibSectionHeaderHTML('Downloaded'));
    }
    else if (view === 'fav') {
        container.innerHTML = amLibSectionHeaderHTML('Favourites');
        const holder = document.createElement('div'); container.appendChild(holder);
        renderSongList(userLibrary.favourites, holder, "No favorites.");
    }
    else { /* 'all' = Songs row. BROWSE BLANK: Browse wale saare gaane
              (global playlist) ab sirf yahin dikhenge — userLibrary.songs
              uska subset tha, isliye poora playlist set lete hain,
              duplicates index se hat jate hain. */
        container.innerHTML = amLibSectionHeaderHTML('Songs');
        const holder = document.createElement('div'); container.appendChild(holder);
        renderSongList(amLibrarySongEntries(), holder, "Library empty.");
    }
}

function renderSongList(entries, container, msg) {
    const validIndices = (entries || []).map(e => resolveSongIndex(e)).filter(idx => idx !== -1 && playlist[idx]);
    if (validIndices.length === 0) { container.innerHTML = `<p style="text-align:center; padding:20px;">${msg}</p>`; return; }
    validIndices.forEach(idx => {
        const song = playlist[idx];
        const div = document.createElement('div');
        div.className = "song-item";
        div.innerHTML = `
            <div class="song-info-container" onclick="loadSong(${idx});">
                <img src="${song.img || defaultImg}">
                <div><h4>${song.name}</h4><p>${song.artist}</p></div>
            </div>
            <div class="status-container" style="display: flex; align-items: center; padding-right: 15px;"></div>`;
        container.appendChild(div);
    });
    updatePlayingUI();
}




/* =================  HOME ENGINE (APPLE MUSIC iOS 26 + JIOSAAVN 6H CACHE) ================= */

// 1. History aur Cache variables
let recentPlayed = JSON.parse(localStorage.getItem('recentlyPlayed')) || [];
let dailyMixIndices = [];

const HOME_SAAVN_CACHE_KEY = 'am_home_saavn_ios26_v5'; // v5: MANAGER 2027-01-01 Remix/Reprise/Eclipsa variant filter, purana cache clear

const HOME_QUERY_POOL = {
    playlists: [
        'punjabi bollywood hits', 'top hindi playlists', 'trending indian playlists',
        'haryanvi hit songs', 'latest punjabi hits', 'bollywood romantic hits',
        'desi hip hop hits', 'top 50 hindi songs'
    ],
    /* MANAGER JUNK FILTER (2026-12-31): Home rows bhi Browse wala rule —
       query mood/search shabd ('latest punjabi hits') nahi, ARTIST naam.
       Generic row har 6h slot me apne artists me se ek ko rotate karti
       hai, taaki search-result/compilation gaane Home par na aayein. */
    rows: [
        { artists: ['Karan Aujla', 'Diljit Dosanjh', 'AP Dhillon', 'Shubh'], title: 'Trending Punjabi' },
        { artists: ['Masoom Sharma', 'Dhanda Nyoliwala', 'Amanraj Gill', 'Raj Mawar'], title: 'Haryanvi Hits' },
        { artists: ['Arijit Singh', 'Shreya Ghoshal', 'Badshah', 'Jubin Nautiyal'], title: 'Bollywood Now' },
        { artists: ['Arijit Singh'], title: 'Arijit Singh' },
        { artists: ['Diljit Dosanjh'], title: 'Diljit Dosanjh' },
        { artists: ['AP Dhillon'], title: 'AP Dhillon' },
        { artists: ['Shreya Ghoshal'], title: 'Shreya Ghoshal' },
        { artists: ['Karan Aujla'], title: 'Karan Aujla' },
        { artists: ['Neha Kakkar'], title: 'Neha Kakkar' },
        { artists: ['Arijit Singh', 'Shreya Ghoshal', 'Atif Aslam', 'Jubin Nautiyal'], title: 'Bollywood Romance' },
        { artists: ['Divine', 'Raftaar', 'KR$NA', 'Badshah'], title: 'Desi Hip Hop' },
        { artists: ['Arijit Singh', 'Shreya Ghoshal', 'Badshah', 'Jubin Nautiyal'], title: 'Top Hindi' }
    ]
};

function currentHomeSlot() {
    return Math.floor(Date.now() / HOME_SAAVN_TTL_MS); // har 6h naya slot
}

function pickRotating(pool, count, seed) {
    const arr = pool.slice();
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor((Math.abs(Math.sin(seed + i)) * 10000) % (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr.slice(0, count);
}
const HOME_SAAVN_TTL_MS = 6 * 60 * 60 * 1000; // 6 Hours

const HOME_PL_SEARCH_MIRRORS = [
    'https://saavn.sumit.co/api/search/playlists',
    'https://jiosavan-api-with-playlist.vercel.app/api/search/playlists',
    'https://saavn.dev/api/search/playlists'
];
const HOME_PL_DETAIL_MIRRORS = [
    'https://saavn.sumit.co/api/playlists',
    'https://jiosavan-api-with-playlist.vercel.app/api/playlists',
    'https://saavn.dev/api/playlists'
];

let _homeSaavnPlaylists = [];
let _homeSaavnRows = [];

function getSaavnImgUrl(arr) {
    const im = Array.isArray(arr) ? arr : [];
    const best = im.find(i => i.quality === '500x500') || im[im.length - 1];
    return (best?.url || best?.link || defaultImg).replace(/^http:\/\//i, 'https://').replace('150x150', '500x500');
}

async function fetchHomeTopPlaylists(query = 'punjabi bollywood hits', limit = 8) {
    for (const base of HOME_PL_SEARCH_MIRRORS) {
        try {
            const json = await fetchJsonWithTimeout(`${base}?query=${encodeURIComponent(query)}&limit=${limit}&_t=${Date.now()}`, 5500);
            const list = json?.data?.results || json?.results || [];
            const parsed = list.map(p => ({
                id: p.id || '',
                name: decodeEntitiesSafe(p.name || p.title || 'Playlist'),
                img: getSaavnImgUrl(p.image),
                sub: decodeEntitiesSafe(p.subtitle || (p.songCount ? `${p.songCount} Songs` : 'JioSaavn Playlist'))
            })).filter(p => p.id);
            if (parsed.length > 0) return parsed;
        } catch (e) {}
    }
    return [];
}

function uniqueCoverTracks(tracks, max = 10) {
    const seenImg = new Set();
    const seenName = new Set();
    const out = [];
    for (const t of (tracks || [])) {
        const imgKey = (t.img || '').split('?')[0];
        const nameKey = (t.name || '').toLowerCase().trim();
        if (!nameKey || seenName.has(nameKey)) continue;
        if (imgKey && imgKey !== defaultImg && seenImg.has(imgKey)) continue; // same album cover repeat na ho
        seenName.add(nameKey);
        if (imgKey) seenImg.add(imgKey);
        out.push(t);
        if (out.length >= max) break;
    }
    return out;
}

async function loadHomeSaavnFeed(force = false) {
    const slot = currentHomeSlot();
    const raw = localStorage.getItem(HOME_SAAVN_CACHE_KEY);
    if (!force && raw) {
        try {
            const c = JSON.parse(raw);
            if (c.slot === slot && (Date.now() - (c.ts || 0)) < HOME_SAAVN_TTL_MS && c.data?.playlists?.length) {
                _homeSaavnPlaylists = c.data.playlists || [];
                _homeSaavnRows = c.data.songRows || [];
                return c.data;
            }
        } catch (e) {}
    }

    const playlistQueries = pickRotating(HOME_QUERY_POOL.playlists, 4, slot);
    const rowDefs = pickRotating(HOME_QUERY_POOL.rows, 3, slot + 99).map((r, i) => {
        const pool = (r.artists && r.artists.length) ? r.artists : [r.query || r.title];
        const artist = pool[Math.abs(slot + i * 3) % pool.length];
        return { ...r, query: artist, artist };
    });

    const [plA, plB, plC, plD, rawRow1, rawRow2, rawRow3] = await Promise.all([
        fetchHomeTopPlaylists(playlistQueries[0], 4),
        fetchHomeTopPlaylists(playlistQueries[1], 4),
        fetchHomeTopPlaylists(playlistQueries[2], 4),
        fetchHomeTopPlaylists(playlistQueries[3], 4),
        searchJioSaavnTracks(rowDefs[0].query, 40) /* MANAGER: filter ke baad bhi row bhare */.catch(() => []),
        searchJioSaavnTracks(rowDefs[1].query, 40) /* MANAGER: filter ke baad bhi row bhare */.catch(() => []),
        searchJioSaavnTracks(rowDefs[2].query, 40) /* MANAGER: filter ke baad bhi row bhare */.catch(() => [])
    ]);

    // Top Picks: 4 alag queries se mix, duplicate playlist/cover hata kar, slot ke hisaab se order rotate
    const seenPl = new Set();
    const seenPlImg = new Set();
    const playlists = pickRotating([plA, plB, plC, plD].flat(), 40, slot + 7)
        .filter(pl => {
            const imgKey = (pl.img || '').split('?')[0];
            if (!pl.id || seenPl.has(pl.id)) return false;
            if (imgKey && imgKey !== defaultImg && seenPlImg.has(imgKey)) return false;
            seenPl.add(pl.id);
            if (imgKey) seenPlImg.add(imgKey);
            return true;
        })
        .slice(0, 10);

    /* MANAGER JUNK FILTER: primary artist match + ban-words + album/
       duration junk + playCount, phir unique cover. Sort playCount par
       taaki duplicate variants me asli popular wala rahe. */
    const cleanHomeRow = (raw, def) => uniqueCoverTracks(
        (typeof amBrowseCleanTracks === 'function')
            ? amBrowseCleanTracks([...(raw || [])].sort((a, b) => (b.playCount || 0) - (a.playCount || 0)),
                { name: def.title, queries: [def.artist] }, { artist: def.artist, cap: 10 })
            : (raw || []), 10);
    const row1 = cleanHomeRow(rawRow1, rowDefs[0]);
    const row2 = cleanHomeRow(rawRow2, rowDefs[1]);
    const row3 = cleanHomeRow(rawRow3, rowDefs[2]);

    const data = {
        playlists,
        songRows: [
            { title: rowDefs[0].title, items: row1 },
            { title: rowDefs[1].title, items: row2 },
            { title: rowDefs[2].title, items: row3 }
        ]
    };

    _homeSaavnPlaylists = playlists;
    _homeSaavnRows = data.songRows;
    if (playlists.length > 0 || row1.length > 0) {
        localStorage.setItem(HOME_SAAVN_CACHE_KEY, JSON.stringify({ ts: Date.now(), slot, data }));
    }

    // Background prefetch: Home render hone ke baad silently saari playlists cache karo
    if (playlists.length > 0) {
        setTimeout(() => prefetchHomePlaylistsTracks(playlists), 1500);
    }

    return data;
}

async function prefetchHomePlaylistsTracks(playlists) {
    window._hspMemCache = window._hspMemCache || {};
    for (const pl of playlists) {
        if (!pl || !pl.id) continue;
        const plCacheKey = `am_pl_tracks_${pl.id}`;

        // Agar already fresh cache hai toh skip karo
        try {
            const existing = JSON.parse(localStorage.getItem(plCacheKey) || 'null');
            if (existing && Array.isArray(existing.tracks) && existing.tracks.length > 0 && (Date.now() - (existing.ts || 0)) < HOME_SAAVN_TTL_MS) {
                window._hspMemCache[pl.id] = existing.tracks;
                continue;
            }
        } catch (e) {}

        // Background mein fetch karke RAM + localStorage mein save karo
        for (const base of HOME_PL_DETAIL_MIRRORS) {
            try {
                const j = await fetchJsonWithTimeout(`${base}?id=${encodeURIComponent(pl.id)}&limit=35`, 4500);
                const songs = j?.data?.songs || j?.songs || [];
                const tracks = songs.map(parseSaavnSongItem).filter(s => s.url).map(t => ({
                    name: t.name,
                    artist: t.artist,
                    url: t.url,
                    img: t.img,
                    saavnId: t.saavnId,
                    isHybrid: true,
                    hybridSource: 'JioSaavn 320k'
                }));
                if (tracks.length > 0) {
                    window._hspMemCache[pl.id] = tracks;
                    try {
                        localStorage.setItem(plCacheKey, JSON.stringify({ ts: Date.now(), tracks }));
                    } catch (err) {
                        Object.keys(localStorage)
                            .filter(k => k.startsWith('am_pl_tracks_'))
                            .forEach(k => localStorage.removeItem(k));
                        try {
                            localStorage.setItem(plCacheKey, JSON.stringify({ ts: Date.now(), tracks }));
                        } catch (e2) {}
                    }
                    break;
                }
            } catch (e) {}
        }

        // Thoda gap taaki phone CPU/network smooth rahe
        await new Promise(r => setTimeout(r, 400));
    }
    console.log(' All Home playlists prefetched in background!');
}


// Made For You generation
function generateDailyMix() {
    dailyMixIndices = [...Array(playlist.length).keys()]
        .sort(() => 0.5 - Math.random())
        .slice(0, 8);
}

// Recently Played logic
function addToRecent(index) {
    recentPlayed = recentPlayed.filter(i => i !== index);
    recentPlayed.unshift(index);
    if (recentPlayed.length > 15) recentPlayed.pop();
    localStorage.setItem('recentlyPlayed', JSON.stringify(recentPlayed));

    if (document.getElementById('home-screen')?.style.display !== 'none') {
        renderHomeScreen();
    }
}

// loadSong override (History update karne ke liye)
const originalLoadSong = loadSong;
loadSong = function(index) {
    originalLoadSong(index);
    addToRecent(index);
};

// Main Home Rendering Function

async function renderHomeScreen() {
    const container = document.getElementById('recent-played-container');
    if (!container) return;

    // 1. Pehle local cache se turant render karo (safe parsing ke saath)
    const raw = localStorage.getItem(HOME_SAAVN_CACHE_KEY);
    let cachedTs = 0;
    let cachedSlot = -1;

    if (raw) {
        try {
            const c = JSON.parse(raw);
            cachedTs = Number(c.ts || 0);
            cachedSlot = Number(c.slot ?? -1);
            if (_homeSaavnPlaylists.length === 0 && c.data) {
                _homeSaavnPlaylists = c.data.playlists || [];
                _homeSaavnRows = c.data.songRows || [];
            }
        } catch (e) {
            cachedTs = 0;
        }
    }

    drawHomeHTML(container);

    // 2. Agar cache missing, corrupt, khali ya 6 ghante se purana hai toh force refresh maaro
    const isExpired = !cachedTs || cachedSlot !== currentHomeSlot() || (Date.now() - cachedTs) >= HOME_SAAVN_TTL_MS || _homeSaavnPlaylists.length === 0;
    if (isExpired) {
        await loadHomeSaavnFeed(true);
        drawHomeHTML(container);
    }
}


/* ===== ANIMATED GRADIENT COVER + ANIMATED CANVAS COVER (2026-12-30) =====
   Search: ANIMATED CANVAS COVER
   Apple "Made for You" mixes jaisa: har playlist ek SINGLE COLOR family
   (sirf orange / sirf purple / sirf red / teal-green / pink...), halka
   halka slow flowing mesh gradient, bada bold safed title top-left,
   neeche chhota artist/sub text. Rainbow multi-hue NAHI.
   Playlist ke andar poora page bhi usi single color se ranga hota hai.
   Tuning: color families AM_GRAD_FAMILIES me, animation speed style.css
   me search amGradDrift (26s/32s/38s — halka halka). */
const AM_GRAD_FAMILIES = [32, 272, 4, 174, 336, 214, 140, 48];
/* hue matlab: 32 orange, 272 purple, 4 red, 174 teal, 336 pink,
   214 blue, 140 green, 48 yellow — Apple mixes wale rang */
function amGradEscape(t){return String(t==null?'':t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
const AM_ANIM_VARIANTS = ['silk-folds','flowing-waves','organic-blobs','diagonal-rays','marble-swirl','aurora-bands'];
/* Har playlist ka ALAG animation pattern (sirf color nahi) — seed se fixed */
function amAnimVariant(seed){
    const str=String(seed||'playlist'); let h=2166136261;
    for(let i=0;i<str.length;i++){ h^=str.charCodeAt(i); h=Math.imul(h,16777619); }
    return Math.abs(h>>9) % AM_ANIM_VARIANTS.length;
}
function amGradientPalette(seed,hueOverride){ /* BROWSE PLAYLIST GRADIENT: category rang match karne ke liye hueOverride */
    const str=String(seed||'playlist');
    let h=0; for(let i=0;i<str.length;i++){h=((h<<5)-h+str.charCodeAt(i))|0;}
    const fam=AM_GRAD_FAMILIES[Math.abs(h)%AM_GRAD_FAMILIES.length];
    const hue=(hueOverride!=null?hueOverride:(fam + ((Math.abs(h>>3)%13)-6) + 360)%360);
    const H=o=>(hue+o+360)%360;
    return {
        hue, variant: amAnimVariant(str), variantName: AM_ANIM_VARIANTS[amAnimVariant(str)],
        /* Gaano ke peeche same-to-same solid playlist color (gehra, readable) */
        solid:`hsl(${H(-12)},82%,23%)`,
        g1:`hsl(${H(-9)},88%,42%)`,   /* gehra base */
        g2:`hsl(${H(7)},95%,55%)`,    /* chamakta main rang */
        g3:`hsl(${H(18)},98%,64%)`,    /* halki roshni (orange->peela, teal->hara) */
        g4:`hsl(${H(-16)},85%,50%)`,   /* dusri taraf ka gehra shade */
        /* PURI PLAYLIST ISI COLOR SE: page gradient neeche black NAHI hota —
           bottom bhi usi hue ka gehra par saaf dikhne wala shade (19-22%),
           warna lambi playlist me song list kaali lagti thi (Vijay check). */
        page:`radial-gradient(130% 90% at 50% 0%, hsl(${hue},85%,36%) 0%, hsl(${H(-8)},84%,29%) 46%, hsl(${H(-14)},80%,23%) 80%, hsl(${H(-16)},78%,20%) 100%)`
    };
}
/* Playlist page ka poora background usi single color me rang do */
function amGradientPageBG(seed){ return amGradientPalette(seed).page; }
function amCanvasBgHTML(seed,hueOverride){
    const p=amGradientPalette(seed,hueOverride);
    return `<canvas class="am-canvas-cover" data-am-hue="${p.hue}" data-am-variant="${p.variant}" data-am-seed="${amGradEscape(String(seed||'playlist'))}" data-am-dark="1" aria-hidden="true"></canvas>`;
}
/* Inner playlist header: animation sirf Play/Shuffle tak, phir blend se
   solid same color jahan gaane start hote hain (Vijay 2026-12-30) */
function amPlaylistHeaderAnimHTML(seed,hueOverride){
    return amCanvasBgHTML(seed,hueOverride) + `<div class="am-pl-blend" aria-hidden="true"></div>`;
}
function amApplyPlaylistPageColor(seed){
    const p=amGradientPalette(seed);
    document.documentElement.style.setProperty('--pl-bg-color', p.solid);
    document.documentElement.style.setProperty('--pl-solid', p.solid);
    const libScreen=document.getElementById('library-screen');
    const contentArea=document.getElementById('library-content-area');
    /* Gaano ke peeche solid same color; animation sirf header me hai */
    if(libScreen){ libScreen.classList.add('am-canvas-page'); libScreen.style.setProperty('background', p.solid, 'important'); }
    if(contentArea) contentArea.style.setProperty('background','transparent','important');
    const old=document.getElementById('am-pl-canvas-bg'); if(old) old.remove();
    if(typeof amCanvasCoversScan==='function') amCanvasCoversScan();
}
function amRemovePlaylistCanvas(){
    const cv=document.getElementById('am-pl-canvas-bg');
    if(cv) cv.remove();
    const libScreen=document.getElementById('library-screen');
    if(libScreen) libScreen.classList.remove('am-canvas-page');
}
function amGradientCoverHTML(seed,title,styleAttr,titleSize,sub){
    const p=amGradientPalette(seed||title);
    const compact=(titleSize||26)<=18;
    /* Har cover par real animated canvas (library cards bhi);
       ek saath max AM_CANVAS.maxActive animate hote hain, baaki static frame. */
    const art = `<canvas class="am-canvas-cover" data-am-hue="${p.hue}" data-am-variant="${p.variant}" data-am-seed="${amGradEscape(String(seed||title||'playlist'))}" aria-hidden="true"></canvas>`;
    return `<div class="am-grad-cover${compact?' am-grad-compact':''}" style="--g1:${p.g1};--g2:${p.g2};--g3:${p.g3};--g4:${p.g4};${styleAttr||''}">`
        + art
        + `<div class="am-grad-brand">&#9835; Music</div>`
        + (title?`<div class="am-grad-title" style="font-size:${titleSize||26}px;">${amGradEscape(title)}</div>`:'')
        + (sub?`<div class="am-grad-sub">${amGradEscape(sub)}</div>`:'')
        + `</div>`;
}

/* ===== ANIMATED CANVAS COVER (Apple animated artwork style, 2026-12-30) =====
   Search: ANIMATED CANVAS COVER
   Vijay: "Animated canvas hote h na" — cover zinda/video jaisa behta hua,
   sirf rang ghumana nahi. Real <canvas> fluid mesh: organic morphing
   light blobs (Lissajous paths + saans jaisi radius breathing), single
   color family per playlist, halki grain + gloss, slow cinematic motion.
   Performance (iPhone): EK shared rAF loop sab covers ke liye, ~30fps
   throttle, DPR cap 1, internal resolution CSS size ka aadha (fluid blur
   me farak nahi padta), offscreen covers IntersectionObserver se pause,
   tab/page hidden par pause, max 6 covers ek saath animate, baaki static
   frame. Library ke chhote cards CSS fallback par hain (canvas nahi).
   Tuning: AM_CANVAS neeche — fps, resScale, maxActive, speed. */
const AM_CANVAS = { fps: 30, dprCap: 1, resScale: 0.5, maxActive: 6, speed: 2.2 }; /* speed: flow kitna zinda (2.2 = halka par saaf behta hua) */
const _amCanvasSet = new Set();
let _amCanvasRaf = 0, _amCanvasLast = 0, _amCanvasNoise = null;
const _amReducedMotion = (typeof matchMedia === 'function') && matchMedia('(prefers-reduced-motion: reduce)').matches;
function _amSeedRand(str){
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return function(){ h = Math.imul(h ^ (h >>> 15), 2246822519); h ^= h >>> 13; return ((h >>> 0) % 10000) / 10000; };
}
function _amNoisePattern(ctx){
    if (!_amCanvasNoise) {
        const n = document.createElement('canvas'); n.width = n.height = 128;
        const nctx = n.getContext('2d'); const img = nctx.createImageData(128, 128);
        for (let i = 0; i < img.data.length; i += 4) {
            const v = 118 + Math.random() * 90;
            img.data[i] = img.data[i+1] = img.data[i+2] = v; img.data[i+3] = 255;
        }
        nctx.putImageData(img, 0, 0); _amCanvasNoise = n;
    }
    return ctx.createPattern(_amCanvasNoise, 'repeat');
}
function _amCanvasSize(e){
    const cw = e.canvas.clientWidth, ch = e.canvas.clientHeight;
    if (!cw || !ch) return false;
    const scale = Math.min(AM_CANVAS.dprCap, window.devicePixelRatio || 1) * (e.dark ? 0.35 : AM_CANVAS.resScale);
    const w = Math.max(60, Math.round(cw * scale)), h = Math.max(60, Math.round(ch * scale));
    if (e.canvas.width !== w || e.canvas.height !== h) { e.canvas.width = w; e.canvas.height = h; e.staticDrawn = false; }
    return true;
}
function _amCanvasDraw2D(e, t){
    const ctx = e.ctx, w = e.canvas.width, h = e.canvas.height, hue = e.hue, dk = e.dark ? 1 : 0;
    const H = o => (hue + o + 360) % 360;
    const breathe = Math.sin(t * 0.00011) * 4; /* rang halka saans leta hai */
    /* Gehra base — single color family */
    const base = ctx.createLinearGradient(0, 0, w * 0.3, h);
    /* dk = playlist page background: poori height par rang zinda rakho.
       Pehle bottom 15% lightness + neeche 0.58 black shade + list wash
       milkar song list solid black kar dete the. Ab bottom 27%. */
    base.addColorStop(0, `hsl(${H(6 + breathe)},92%,${46 - dk * 6}%)`);
    base.addColorStop(0.55, `hsl(${H(-8)},88%,${36 - dk * 3}%)`);
    base.addColorStop(1, `hsl(${H(-16)},84%,${24 + dk * 3}%)`);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    /* Behte hue organic light blobs — video-canvas wali feeling */
    ctx.globalCompositeOperation = 'screen';
    for (const b of e.blobs) {
        const tt = t * 0.001 * AM_CANVAS.speed * b.speed + b.phase;
        const x = w * (b.cx + Math.sin(tt * b.fx) * b.ax + Math.sin(tt * 0.37 + b.phase) * 0.05);
        const y = h * (b.cy + Math.cos(tt * b.fy) * b.ay + Math.cos(tt * 0.29 + b.phase * 1.7) * 0.05);
        const r = Math.max(w, h) * b.r * (1 + Math.sin(tt * 0.8 + b.phase) * 0.16);
        const ba = b.alpha * (dk ? 0.9 : 1);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `hsla(${H(b.hueOff + breathe)},98%,${b.light - dk * 6}%,${ba})`);
        g.addColorStop(0.55, `hsla(${H(b.hueOff)},95%,${b.light - 10 - dk * 5}%,${ba * 0.45})`);
        g.addColorStop(1, 'hsla(0,0%,0%,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
        /* Satellite glow — blob ka shape morph hota lage */
        const sx = x + Math.cos(tt * 0.6 + b.phase) * r * 0.42;
        const sy = y + Math.sin(tt * 0.53 + b.phase) * r * 0.36;
        const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 0.55);
        sg.addColorStop(0, `hsla(${H(b.hueOff + 14)},100%,${Math.min(78, b.light + 10 - dk * 6)}%,${ba * 0.55})`);
        sg.addColorStop(1, 'hsla(0,0%,0%,0)');
        ctx.fillStyle = sg;
        ctx.beginPath(); ctx.arc(sx, sy, r * 0.55, 0, 6.2832); ctx.fill();
    }
    /* Dheere guzarti roshni ki lehar (light sweep) */
    ctx.globalCompositeOperation = 'overlay';
    const sweepX = ((t * 0.000016 * AM_CANVAS.speed + e.sweepOff) % 1.6 - 0.3) * w;
    const sweep = ctx.createLinearGradient(sweepX - w * 0.35, 0, sweepX + w * 0.35, h);
    sweep.addColorStop(0, 'rgba(255,255,255,0)');
    sweep.addColorStop(0.5, 'rgba(255,255,255,0.16)');
    sweep.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sweep; ctx.fillRect(0, 0, w, h);
    /* Variant farak 2D fallback me bhi (rays / aurora / waves) */
    if (e.variant === 3 || e.variant === 5 || e.variant === 1) {
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < 5; i++) {
            const off = ((t * 0.00003 * AM_CANVAS.speed + i / 5 + e.sweepOff) % 1.4 - 0.2);
            ctx.fillStyle = `hsla(${H(20)},100%,72%,0.13)`;
            ctx.beginPath();
            if (e.variant === 3) { ctx.moveTo(off*w,0); ctx.lineTo(off*w+w*0.16,0); ctx.lineTo(off*w-w*0.25,h); ctx.lineTo(off*w-w*0.41,h); }
            else { const yy = off*h; ctx.moveTo(0,yy); ctx.quadraticCurveTo(w*0.5, yy + Math.sin(t*0.0004+i)*h*0.08, w, yy); ctx.lineTo(w,yy+h*0.09); ctx.quadraticCurveTo(w*0.5, yy+h*0.09+Math.cos(t*0.0004+i)*h*0.08, 0, yy+h*0.09); }
            ctx.closePath(); ctx.fill();
        }
    }
    /* Film grain — animated artwork wali texture */
    ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = 0.07;
    ctx.save();
    ctx.translate(-((t * 0.02) % 128), -((t * 0.013) % 128));
    ctx.fillStyle = _amNoisePattern(ctx); ctx.fillRect(0, 0, w + 128, h + 128);
    ctx.restore(); ctx.globalAlpha = 1;
    /* Upar gloss, neeche shade — title/sub readable rahe */
    ctx.globalCompositeOperation = 'source-over';
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, dk ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.10)');
    shade.addColorStop(0.3, 'rgba(255,255,255,0)');
    shade.addColorStop(0.55, 'rgba(0,0,0,0)');
    shade.addColorStop(1, dk ? 'rgba(0,0,0,0.16)' : 'rgba(0,0,0,0.30)'); /* page bg: neeche black fade NAHI, poori playlist isi color se */
    ctx.fillStyle = shade; ctx.fillRect(0, 0, w, h);
}

/* ===== SILK SHADER (Gemini reference look, Vijay 2026-12-30) =====
   Search: SILK SHADER
   Upar ke cards ka look same-to-same: WebGL fragment shader domain-warping
   FBM liquid silk — curved ridges/folds, shadow creases, specular sheen.
   EK hi shared WebGL context hai (offscreen), har visible cover par
   drawImage se copy hota hai — contexts ki limit wala jhanjhat nahi.
   Palette har playlist ki single color family se (c1 deep, c2 mid,
   c3 bright fold, c4 specular), seed playlist se fixed.
   Tuning: AM_SILK neeche — speed (halka movement), octaves quality. */
const AM_SILK = { speed: 1, octaves: 4 };
let _amSilk = null, _amSilkFailed = false;
function _amHslRgb(h, sat, li){
    h = ((h % 360) + 360) % 360 / 360; sat /= 100; li /= 100;
    const f = n => { const k = (n + h * 12) % 12; const a = sat * Math.min(li, 1 - li);
        return li - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1))); };
    return [f(0), f(8), f(4)];
}
function _amSilkInit(){
    if (_amSilk || _amSilkFailed) return _amSilk;
    try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true })
                || canvas.getContext('experimental-webgl');
        if (!gl) throw new Error('no webgl');
        const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p,0.0,1.0); }';
        const FRAG = `
precision highp float;
uniform vec2 u_res; uniform float u_time; uniform float u_seed; uniform float u_dark; uniform float u_variant;
uniform vec3 u_c1; uniform vec3 u_c2; uniform vec3 u_c3; uniform vec3 u_c4;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float v=0.0, a=0.55; mat2 rot=mat2(0.80,0.60,-0.60,0.80);
  for(int i=0;i<${AM_SILK.octaves};i++){ v+=a*noise(p); p=rot*p*2.02; a*=0.52; } return v; }
void main(){
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p = uv; p.x *= u_res.x / u_res.y;
  float t = u_time * 0.055;
  vec2 q = vec2(fbm(p*1.6 + vec2(u_seed,0.0) + vec2(0.0,t)),
                fbm(p*1.6 + vec2(5.2,1.3) + vec2(t*0.8,0.0)));
  vec2 r = vec2(fbm(p*1.6 + 2.6*q + vec2(1.7,9.2) + vec2(t*0.6,-t*0.4)),
                fbm(p*1.6 + 2.6*q + vec2(8.3,2.8) + vec2(-t*0.5,t*0.7)));
  float f; float ridge; float flow;
  if(u_variant < 0.5){ /* 0 silk folds */
    f = fbm(p*1.6 + 3.2*r);
    ridge = pow(1.0 - abs(2.0*f - 1.0), 1.6);
    flow = fbm(vec2((p.x+p.y)*1.1,(p.y-p.x)*2.4) + 2.0*r + t*0.5);
  } else if(u_variant < 1.5){ /* 1 flowing waves / ribbons */
    float w = sin((uv.y*3.2 + fbm(p*1.5 + vec2(u_seed,t*0.35))*4.2 - t*0.9) * 3.14159);
    f = 0.5 + 0.5*w; ridge = pow(1.0-abs(w), 2.0); flow = fbm(p*1.8 + 1.8*r);
  } else if(u_variant < 2.5){ /* 2 organic blobs */
    float b = fbm(p*2.3 + vec2(u_seed*0.7, -t*0.45) + 1.4*q);
    f = smoothstep(0.28,0.82,b); ridge = pow(smoothstep(0.42,0.92,b),1.4); flow = b;
  } else if(u_variant < 3.5){ /* 3 diagonal rays / beams */
    float d = (uv.x + uv.y) * 7.0 + fbm(p*1.7 + vec2(t*0.3,u_seed))*2.6 - t*0.55;
    float beam = sin(d * 3.14159);
    f = 0.5 + 0.5*beam; ridge = pow(max(beam,0.0),3.0); flow = fbm(p*2.0 + r);
  } else if(u_variant < 4.5){ /* 4 marble swirl */
    float m = sin(((p.x*1.8 + p.y*2.6) + fbm(p*2.6 + vec2(u_seed,t*0.25))*7.5 - t*0.7) * 3.14159);
    f = 0.5 + 0.5*m; ridge = pow(1.0-abs(m),3.0); flow = fbm(p*2.2 + 2.0*q);
  } else { /* 5 aurora bands */
    float band = sin((uv.y*4.0 + sin(uv.x*5.0 + t*1.1 + u_seed)*0.38 + fbm(p*1.6+vec2(0.0,t*0.4))*2.2) * 3.14159);
    f = 0.5 + 0.5*band; ridge = pow(max(band,0.0),2.2); flow = fbm(vec2(p.x*1.2,p.y*2.8) + r + t*0.4);
  }
  float shade = smoothstep(0.15,0.95,f);
  float sheen = pow(clamp(ridge*flow*1.7,0.0,1.0),3.0);
  float crease = smoothstep(0.55,0.0,ridge)*0.35;
  vec3 col = mix(u_c1,u_c2,shade);
  col = mix(col,u_c3,clamp(ridge*0.85,0.0,1.0));
  col = mix(col,u_c4,sheen*0.85);
  col *= 1.0 - crease;
  float vig = smoothstep(1.25,0.45,length(uv-0.5));
  col *= mix(0.82,1.05,vig);
  /* Page background: rang neeche tak zinda, black fade nahi */
  col = mix(col, col*0.78 + u_c1*0.22, u_dark);
  gl_FragColor = vec4(col,1.0);
}`;
        const compile = (type, src) => { const sh = gl.createShader(type);
            gl.shaderSource(sh, src); gl.compileShader(sh);
            if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
            return sh; };
        const prog = gl.createProgram();
        gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
        gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
        gl.useProgram(prog);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'p');
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        const uni = {}; ['u_res','u_time','u_seed','u_dark','u_variant','u_c1','u_c2','u_c3','u_c4']
            .forEach(n => uni[n] = gl.getUniformLocation(prog, n));
        canvas.addEventListener('webglcontextlost', ev => { ev.preventDefault(); _amSilk = null; _amSilkFailed = true; });
        _amSilk = { canvas, gl, uni };
    } catch (err) { _amSilkFailed = true; _amSilk = null; }
    return _amSilk;
}
function _amSilkDraw(e, t){
    const silk = _amSilkInit();
    if (!silk) return false;
    const { canvas, gl, uni } = silk;
    const w = e.canvas.width, h = e.canvas.height;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    const hue = e.hue, H = o => hue + o;
    /* Gemini themes jaisi palette, par har playlist ki apni color family se */
    gl.uniform3fv(uni.u_c1, _amHslRgb(H(-9), 88, e.dark ? 30 : 34));
    gl.uniform3fv(uni.u_c2, _amHslRgb(H(7), 95, e.dark ? 42 : 50));
    gl.uniform3fv(uni.u_c3, _amHslRgb(H(18), 98, e.dark ? 54 : 62));
    gl.uniform3fv(uni.u_c4, _amHslRgb(H(26), 100, e.dark ? 72 : 80));
    gl.uniform2f(uni.u_res, w, h);
    gl.uniform1f(uni.u_time, (t * 0.001 * AM_SILK.speed) + e.silkSeed);
    gl.uniform1f(uni.u_seed, e.silkSeed);
    gl.uniform1f(uni.u_dark, e.dark ? 1 : 0);
    gl.uniform1f(uni.u_variant, e.variant || 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    e.ctx.globalCompositeOperation = 'source-over'; e.ctx.globalAlpha = 1;
    e.ctx.drawImage(canvas, 0, 0);
    /* Halki grain + gloss, title readable rahe */
    e.ctx.globalCompositeOperation = 'overlay'; e.ctx.globalAlpha = 0.06;
    e.ctx.fillStyle = _amNoisePattern(e.ctx); e.ctx.fillRect(0, 0, w, h);
    e.ctx.globalAlpha = 1; e.ctx.globalCompositeOperation = 'source-over';
    const shade = e.ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(255,255,255,0.08)');
    shade.addColorStop(0.35, 'rgba(255,255,255,0)');
    shade.addColorStop(1, e.dark ? 'rgba(0,0,0,0.10)' : 'rgba(0,0,0,0.26)');
    e.ctx.fillStyle = shade; e.ctx.fillRect(0, 0, w, h);
    return true;
}
function _amCanvasDraw(e, t){
    if (!_amSilkDraw(e, t)) _amCanvasDraw2D(e, t); /* WebGL fail = purana 2D canvas fallback */
}

function _amCanvasLoop(now){
    _amCanvasRaf = 0;
    if (document.hidden || _amCanvasSet.size === 0) return;
    if (now - _amCanvasLast < 1000 / AM_CANVAS.fps) { _amCanvasRaf = requestAnimationFrame(_amCanvasLoop); return; }
    _amCanvasLast = now;
    let active = 0, anyVisible = false;
    for (const e of Array.from(_amCanvasSet).reverse()) { /* naye (playlist page) pehle animate */
        if (!e.canvas.isConnected) { _amCanvasSet.delete(e); if (_amCanvasIO) _amCanvasIO.unobserve(e.canvas); continue; }
        if (!e.visible) continue;
        anyVisible = true;
        if (!_amCanvasSize(e)) continue;
        if (_amReducedMotion || active >= AM_CANVAS.maxActive) {
            if (!e.staticDrawn) { _amCanvasDraw(e, e.phaseT); e.staticDrawn = true; }
            continue;
        }
        active++; e.staticDrawn = false;
        _amCanvasDraw(e, now + e.phaseT);
    }
    if (anyVisible && !_amReducedMotion) _amCanvasRaf = requestAnimationFrame(_amCanvasLoop);
}
function _amCanvasKick(){ if (!_amCanvasRaf && !document.hidden) _amCanvasRaf = requestAnimationFrame(_amCanvasLoop); }
const _amCanvasIO = (typeof IntersectionObserver === 'function') ? new IntersectionObserver(entries => {
    for (const en of entries) { const e = en.target.__amCanvasEntry; if (e) e.visible = en.isIntersecting; }
    _amCanvasKick();
}, { threshold: 0.04 }) : null;
function amCanvasCoversScan(){
    document.querySelectorAll('canvas.am-canvas-cover:not([data-am-init])').forEach(canvas => {
        canvas.setAttribute('data-am-init', '1');
        const rand = _amSeedRand(canvas.getAttribute('data-am-seed') || 'playlist');
        const blobs = [];
        const defs = [
            { hueOff: 18, light: 66, alpha: 0.85, r: 0.62 },  /* halki roshni */
            { hueOff: 7,  light: 56, alpha: 0.80, r: 0.78 },  /* main chamak */
            { hueOff: -16, light: 44, alpha: 0.75, r: 0.85 }, /* gehra shade */
            { hueOff: 24, light: 72, alpha: 0.55, r: 0.45 },  /* chhota highlight */
            { hueOff: -6, light: 50, alpha: 0.65, r: 0.70 }
        ];
        for (const d of defs) blobs.push(Object.assign({}, d, {
            cx: 0.18 + rand() * 0.64, cy: 0.15 + rand() * 0.7,
            ax: 0.10 + rand() * 0.14, ay: 0.08 + rand() * 0.12,
            fx: 0.11 + rand() * 0.10, fy: 0.09 + rand() * 0.09,
            speed: 0.8 + rand() * 0.5, phase: rand() * 6.2832
        }));
        const entry = {
            canvas, ctx: canvas.getContext('2d'),
            hue: parseFloat(canvas.getAttribute('data-am-hue')) || 32,
            variant: parseInt(canvas.getAttribute('data-am-variant') || '0', 10) || 0,
            dark: canvas.getAttribute('data-am-dark') === '1',
            blobs, visible: !_amCanvasIO, staticDrawn: false,
            phaseT: rand() * 60000, sweepOff: rand(), silkSeed: rand() * 40
        };
        canvas.__amCanvasEntry = entry;
        _amCanvasSet.add(entry);
        if (_amCanvasIO) _amCanvasIO.observe(canvas);
    });
    _amCanvasKick();
}
if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', _amCanvasKick);
    let _amScanTimer = 0;
    const _amScheduleScan = () => { clearTimeout(_amScanTimer); _amScanTimer = setTimeout(amCanvasCoversScan, 120); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _amScheduleScan);
    else _amScheduleScan();
    /* Rerender par naye covers apne aap uth jayein, purane loop me saaf ho jate hain */
    if (typeof MutationObserver === 'function') {
        const startMO = () => { if (document.body) new MutationObserver(_amScheduleScan).observe(document.body, { childList: true, subtree: true }); };
        if (document.body) startMO(); else document.addEventListener('DOMContentLoaded', startMO);
    }
}

function drawHomeHTML(container) {
    let homeHTML = '';

    // --- ROW 1: TOP PICKS FOR YOU (Tall Portrait JioSaavn Playlists) ---
    if (_homeSaavnPlaylists.length > 0) {
        const kickers = ['Made for You', 'Top Playlist', 'Trending Mix', 'Curated Pick', 'Essential Hits', 'Daily Mix'];
        homeHTML += `
            <div class="home-section" style="margin-bottom: 30px; padding-left: 16px;">
                <h2 style="font-size:22px; margin:0 0 12px; font-weight:700; letter-spacing:-0.45px;">Top Picks for You</h2>
                <div class="scroll-row" style="display:flex; overflow-x:auto; gap:14px; scrollbar-width:none; padding:0 16px 6px 0;">
                    ${_homeSaavnPlaylists.map((pl, i) => `
                        <div class="home-card" onclick="openHomeSaavnPlaylist(${i})" style="min-width:236px; max-width:236px; flex-shrink:0; cursor:pointer;">
                            <div style="font-size:12px; font-weight:500; color:rgba(235,235,245,0.58); margin-bottom:6px;">${kickers[i % kickers.length]}</div>
                            <div style="position:relative; width:236px; height:302px; border-radius:16px; overflow:hidden; background:#1c1c1e; box-shadow:0 12px 30px rgba(0,0,0,0.55);">
                                ${amGradientCoverHTML(pl.id||pl.name, pl.name, 'width:100%;height:100%;', 29, pl.sub)}
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>`;
    }

    // --- ROW 2: RECENTLY PLAYED ---
    if (recentPlayed.length > 0) {
        homeHTML += createHomeRow('Recently Played', recentPlayed, true);
    }

    // --- ROW 3+: LIVE JIOSAAVN TRENDING ROWS ---
    window._homeSaavnFlat = [];
    let flatOffset = 0;
    _homeSaavnRows.forEach(row => {
        if (!row.items || row.items.length === 0) return;
        const start = flatOffset;
        window._homeSaavnFlat.push(...row.items);
        flatOffset += row.items.length;

        homeHTML += `
            <div class="home-section" style="margin-bottom: 30px; padding-left: 16px;">
                <div style="display:flex; justify-content:space-between; align-items:center; padding-right:16px; margin-bottom:12px;">
                    <h2 style="font-size:22px; margin:0; font-weight:700; letter-spacing:-0.45px;">${row.title} <span style="color:#8e8e93; font-size:19px;">›</span></h2>
                </div>
                <div class="scroll-row" style="display:flex; overflow-x:auto; gap:14px; scrollbar-width:none; padding:0 16px 5px 0;">
                    ${row.items.map((s, i) => `
                        <div class="home-card" onclick="playHomeSaavnTrack(${start + i})" style="min-width:146px; max-width:146px; cursor:pointer; flex-shrink:0;">
                            <img src="${s.img || defaultImg}" loading="lazy" style="width:146px; height:146px; border-radius:12px; object-fit:cover; box-shadow:0 8px 20px rgba(0,0,0,0.48); background:#1c1c1e;">
                            <p style="margin:8px 0 2px; font-size:13.5px; font-weight:600; color:#fff; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${s.name}</p>
                            <span style="display:block; font-size:12px; color:#8e8e93; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${s.artist}</span>
                        </div>
                    `).join('')}
                </div>
            </div>`;
    });

    // --- ROW 4: MADE FOR YOU ---
    if (dailyMixIndices.length === 0) generateDailyMix();
    homeHTML += createHomeRow('Made For You', dailyMixIndices, false);

    // --- ROW 5+: USER PLAYLISTS ---
    const currentLib = JSON.parse(localStorage.getItem('userLibrary')) || userLibrary;
    if (currentLib.playlists) {
        Object.keys(currentLib.playlists).forEach(name => {
            const indices = currentLib.playlists[name];
            if (indices && indices.length > 0) {
                homeHTML += createHomeRow(name, indices, false);
            }
        });
    }

    container.innerHTML = homeHTML || `<p style="text-align:center; margin-top:50px; color:#444;">No Music Found</p>`;
}


/* Queue source rule: Home row = Straight (usi row ke hisaab se), Search = Smart */
window._straightRowQueue = null;
function setQueueModeSilent(mode) {
    playerQueueMode = mode;
    localStorage.setItem('player_queue_mode', mode);
    if (typeof updatePlayerModeButtonUI === 'function' && typeof findPlayerModeButton === 'function') {
        updatePlayerModeButtonUI(findPlayerModeButton());
    }
    if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
}
function playFromHomeRow(title, items, pos) {
    // items: [{song, libIdx}] — queue isi row ke order me chalegi (Straight)
    if (typeof amSetQueueSource === 'function') amSetQueueSource('straight', 'Home', title);
    window._straightRowQueue = { title, items, pos };
    setQueueModeSilent('straight');
    const item = items[pos];
    if (!item) return;
    /* HOME TAP NO MAXIMIZE (Vijay 2026-12-31): Home rows/cards se
       gaana sirf mini player me chalega, maximize nahi khulega.
       Mini body tap hi maximize karega. loadSong/playTemporary
       mini title/art update karke use dikhate hain. */
    if (item.libIdx !== null && item.libIdx !== undefined && playlist[item.libIdx]) {
        window.__tempPlayingSong = null;
        currentIndex = item.libIdx;
        loadSong(currentIndex);
    } else if (item.song) {
        playSelectedCloudSong(item.song, { noMaximize: true });
    }
    if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
}
function playStraightRowItem(pos, opts) { /* MINI NEXT NO MAXIMIZE */
    const q = window._straightRowQueue;
    if (!q || !q.items[pos]) return;
    q.pos = pos;
    const item = q.items[pos];
    if (item.libIdx !== null && item.libIdx !== undefined && playlist[item.libIdx]) {
        window.__tempPlayingSong = null;
        currentIndex = item.libIdx;
        loadSong(currentIndex);
        /* NO MAXIMIZE ANYWHERE: queue drawer tap bhi mini me */
    } else if (item.song) {
        playSelectedCloudSong(item.song, { noMaximize: true }); /* NO MAXIMIZE ANYWHERE */
    }
    if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
}
function playFromSearch(actionFn) {
    if (typeof amSetQueueSource === 'function') amSetQueueSource('smart', 'Search', '');
    window._straightRowQueue = null;
    const wasSmart = playerQueueMode === 'smart';
    setQueueModeSilent('smart');
    if (!wasSmart) { ytUpNextQueue = []; saveLockedSmartQueue(); }
    actionFn();
    // Smart queue naye gaane ke hisaab se bharo (loadSong/playTemporary bhi karta hai, ye backup hai)
    const active = (typeof getCurrentlyPlayingSong === 'function') ? getCurrentlyPlayingSong() : null;
    if (active && ytUpNextQueue.length === 0 && typeof fetchYouTubeBrainSuggestions === 'function') {
        window.__smartQueueLocked = false;
        fetchYouTubeBrainSuggestions(active, false);
    }
    if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
}

function playHomeSaavnTrack(flatIdx) {
    const s = window._homeSaavnFlat?.[flatIdx];
    if (!s) return;
    let offset = 0;
    for (const row of _homeSaavnRows) {
        if (!row.items || !row.items.length) continue;
        if (flatIdx < offset + row.items.length) {
            playFromHomeRow(row.title, row.items.map(song => ({ song, libIdx: null })), flatIdx - offset);
            return;
        }
        offset += row.items.length;
    }
    playFromHomeRow('Home', [{ song: s, libIdx: null }], 0);
}

// Home Row Generator (Local Songs)
window._homeLocalRows = {};
let _homeLocalRowSeq = 0;
function playHomeLocalTrack(rowId, pos) {
    const row = window._homeLocalRows[rowId];
    if (!row) return;
    playFromHomeRow(row.title, row.items, pos);
}
function createHomeRow(title, indices, showSeeAll) {
    const rowId = 'hlr' + (_homeLocalRowSeq++);
    const rowItems = [];
    indices.forEach(entry => {
        const idx = resolveSongIndex(entry);
        if (idx !== -1 && playlist[idx]) rowItems.push({ song: playlist[idx], libIdx: idx });
    });
    window._homeLocalRows[rowId] = { title, items: rowItems };
    let row = `
        <div class="home-section" style="margin-bottom: 30px; padding-left: 16px;">
            <div style="display:flex; justify-content:space-between; align-items:center; padding-right:16px; margin-bottom:12px;">
                <h2 style="font-size:22px; margin:0; font-weight:700; letter-spacing:-0.45px;">${title}</h2>
                ${showSeeAll ? `<span onclick="showFullRecentList()" style="color:#ff3b30; font-size:14px; font-weight:500; cursor:pointer;">See All</span>` : ''}
            </div>
            <div class="scroll-row" style="display:flex; overflow-x:auto; gap:14px; scrollbar-width:none; padding:0 16px 5px 0;">`;

    let _rowPos = -1;
    indices.forEach(entry => {
        const idx = resolveSongIndex(entry);
        const s = idx !== -1 ? playlist[idx] : null;
        if (s) {
            _rowPos++;
            row += `
                <div class="home-card" onclick="playHomeLocalTrack('${rowId}', ${_rowPos});" style="min-width:146px; max-width:146px; cursor:pointer; flex-shrink:0;">
                    <img src="${s.img || defaultImg}" style="width:146px; height:146px; border-radius:12px; object-fit:cover; box-shadow:0 8px 20px rgba(0,0,0,0.48); background:#1c1c1e;">
                    <p style="margin:8px 0 2px; font-size:13.5px; font-weight:600; color:#fff; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${s.name}</p>
                    <span style="display:block; font-size:12px; color:#8e8e93; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${s.artist}</span>
                </div>`;
        }
    });

    row += `</div></div>`;
    return row;
}

// Full-Page Adaptive Color Playlist Opener (for Top Picks JioSaavn Playlists)
async function openHomeSaavnPlaylist(plIdx) {
    const pl = _homeSaavnPlaylists[plIdx];
    if (!pl) return;

    const existing = document.getElementById('home-saavn-pl-page');
    if (existing) existing.remove();
    const existingBg = document.getElementById('hsp-bg');
    if (existingBg) existingBg.remove();

    const page = document.createElement('div');
    page.id = 'home-saavn-pl-page';
    const _hspPal = amGradientPalette(pl.id||pl.name);
    page.style.cssText = `
        position: fixed; inset: 0; z-index: 19400;
        background: ${_hspPal.solid}; --pl-solid:${_hspPal.solid}; overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        padding-bottom: 165px;
        transform: translateX(100%);
        transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);
    `;

    page.innerHTML = `
        <div class="am-pl-anim-header" style="position:relative; padding-top:max(14px, env(safe-area-inset-top)); background:${_hspPal.solid}; --pl-solid:${_hspPal.solid};"> <!-- PLAYLIST GRADIENT BLACK BAND FIX: blend ko wahi solid rang mile -->
            ${amPlaylistHeaderAnimHTML(pl.id||pl.name)}
            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 18px; position:relative; z-index:2;">
                <button onclick="closeHomeSaavnPlaylist()" style="width:36px; height:36px; border-radius:50%; border:0.5px solid rgba(255,255,255,0.22); background:rgba(0,0,0,0.34); backdrop-filter:blur(16px); -webkit-backdrop-filter:blur(16px); color:#fff; font-size:20px; display:flex; align-items:center; justify-content:center; cursor:pointer;">‹</button>
            </div>
            <!-- SILK SHADER header (Vijay 2026-12-30): animation ke liye square
                 jitni jagah full-bleed (peeche fixed silk canvas dikhta hai,
                 koi floating square card nahi), phir playlist name -->
            <div class="am-silk-header-space" aria-hidden="true"></div>
            <div style="display:flex; flex-direction:column; align-items:center; text-align:center; padding:6px 26px 30px; position:relative; z-index:2;">
                <h1 style="font-size:28px; font-weight:800; color:#fff; margin:0; letter-spacing:-0.5px;">${pl.name}</h1>
                <p id="hsp-sub" style="color:rgba(255,255,255,0.72); margin-top:5px; font-size:14px; font-weight:500;">Loading tracks...</p>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; width:100%; margin-top:18px;">
                    <button id="hsp-play-all" style="height:46px; border-radius:23px; border:none; background:#fff; color:#000; font-size:15px; font-weight:700; cursor:pointer;">▶ Play</button>
                    <button id="hsp-shuffle" style="height:46px; border-radius:23px; border:0.5px solid rgba(255,255,255,0.2); background:rgba(255,255,255,0.16); color:#fff; font-size:15px; font-weight:600; cursor:pointer;">⇄ Shuffle</button>
                </div>
            </div>
        </div>
        <div id="hsp-tracks" class="am-pl-songs-solid" style="padding:4px 18px 20px; background:${_hspPal.solid};">
                <p style="text-align:center; padding:30px; color:rgba(255,255,255,0.6);">Fetching playlist songs...</p>
        </div>
    `;
    /* Animation sirf header (Play/Shuffle tak), phir blend se solid same
       color gaano ke peeche — fixed full-page canvas hata diya. */
    document.documentElement.style.setProperty('--pl-solid', _hspPal.solid);
    document.body.appendChild(page);
    /* FIX playlist-open invisible (2026-12-30): page translateX(100%) se
       shuru hota hai; use andar lane wala step gayab tha, aur cache-hit par
       function early-return kar jata tha — DOM load hota tha par page screen
       ke bahar hi rehta tha, Home dikhta rehta tha. Slide-in append ke turant
       baad, cache/fetch se PEHLE chalao taaki har raaste par page dikhe. */
    void page.offsetWidth; /* reflow: transition start position pakka */
    requestAnimationFrame(() => {
        if (!page.isConnected) return;
        page.style.transform = 'translateX(0)';
        const _clearTf = () => {
            if (page.isConnected && (page.style.transform === 'translateX(0px)' || page.style.transform === 'translateX(0)')) {
                page.style.transform = 'none';
                /* SEARCH CIRCLE STALE FIX: slide-in settle hote hi pakka
                   snapshot refresh (agla frame, settled layout par) */
                requestAnimationFrame(() => { if (page.isConnected && window.__amDockSnapshot) window.__amDockSnapshot(0); });
            }
        };
        page.addEventListener('transitionend', _clearTf, { once: true });
        setTimeout(_clearTf, 450); /* transitionend na aaye to bhi */
    });
    if (typeof amCanvasCoversScan === 'function') amCanvasCoversScan();
    if (window.__amDockSnapshot) { window.__amDockSnapshot(0); window.__amDockSnapshot(360); } /* DOCK SNAPSHOT LAYER FIX: slide-in ke baad bhi */
    // Page background cover wala single color hi hai (amGradientPageBG) — image se rang nahi lena.

    // 0. RAM Cache (0ms instant — jab tak app khula hai)
    window._hspMemCache = window._hspMemCache || {};
    const plCacheKey = `am_pl_tracks_${pl.id}`;
    let tracks = window._hspMemCache[pl.id] || [];

    // 1. Check localStorage if RAM cache is empty
    if (tracks.length === 0) {
        try {
            const rawSaved = localStorage.getItem(plCacheKey);
            if (rawSaved) {
                const saved = JSON.parse(rawSaved);
                if (Array.isArray(saved.tracks) && saved.tracks.length > 0 && (Date.now() - (saved.ts || 0)) < HOME_SAAVN_TTL_MS) {
                    tracks = saved.tracks;
                    window._hspMemCache[pl.id] = tracks;
                }
            }
        } catch (e) {
            console.warn('Playlist cache read error:', e);
        }
    }

    console.log('HSP Cache Check:', pl.name, 'tracks found:', tracks.length);

    // 2. Helper: Tracks ko screen par dikhao
    const renderHspTracks = (list) => {
        window._hspTracks = list;
        const subEl = document.getElementById('hsp-sub');
        const listEl = document.getElementById('hsp-tracks');
        if (!subEl || !listEl) return;

        if (!list.length) {
            subEl.textContent = 'Could not load tracks';
            listEl.innerHTML = '';
            return;
        }

        window._activeHomePlName = pl.name;
        window.playHspTrack = function(idx, shuffle = false) {
            if (!window._hspTracks || !window._hspTracks.length) return;
            window._activeSaavnQueue = shuffle
                ? [...window._hspTracks].sort(() => Math.random() - 0.5)
                : [...window._hspTracks];
            window._activeSaavnQueueIdx = shuffle ? 0 : idx;
            window._activeHomePlName = pl.name;
            if (typeof amSetQueueSource === 'function') amSetQueueSource('playlist', 'Home', pl.name);
            window._straightRowQueue = null;

            playerQueueMode = 'playlist';
            localStorage.setItem('player_queue_mode', 'playlist');
            if (typeof updatePlayerModeButtonUI === 'function' && typeof findPlayerModeButton === 'function') {
                updatePlayerModeButtonUI(findPlayerModeButton());
            }

            playSelectedCloudSong(window._activeSaavnQueue[window._activeSaavnQueueIdx], { noMaximize: true });
            if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
        };

        subEl.textContent = `${list.length} Songs • JioSaavn 320k`;
        listEl.innerHTML = list.map((t, i) => `
            <div onclick="playHspTrack(${i}, false)" style="display:flex; align-items:center; gap:12px; padding:10px 0; border-bottom:0.5px solid rgba(255,255,255,0.12); cursor:pointer;">
                <img src="${t.img || defaultImg}" loading="lazy" style="width:46px; height:46px; border-radius:8px; object-fit:cover; flex-shrink:0;">
                <div style="flex:1; min-width:0;">
                    <div style="font-size:15px; font-weight:500; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${t.name}</div>
                    <div style="font-size:12.5px; color:rgba(255,255,255,0.65); margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${t.artist}</div>
                </div>
                <span style="color:rgba(255,255,255,0.55); font-size:14px;">⋯</span>
            </div>
        `).join('');

        document.getElementById('hsp-play-all').onclick = () => playHspTrack(0, false);
        document.getElementById('hsp-shuffle').onclick = () => playHspTrack(0, true);
        if (window.__amDockSnapshot) window.__amDockSnapshot(380); /* DOCK SNAPSHOT LAYER FIX: slide-in khatm hone ke baad */
    };

    // 3. Agar cache mein tracks mil gaye toh TURANT render karo (zero loading text!)
    if (tracks.length > 0) {
        renderHspTracks(tracks);
        return;
    }

    // 4. Warna fetch karke RAM + localStorage dono mein save karo
    for (const base of HOME_PL_DETAIL_MIRRORS) {
        try {
            const j = await fetchJsonWithTimeout(`${base}?id=${encodeURIComponent(pl.id)}&limit=35`, 4500);
            const songs = j?.data?.songs || j?.songs || [];
            tracks = songs.map(parseSaavnSongItem).filter(s => s.url).map(t => ({
                name: t.name,
                artist: t.artist,
                url: t.url,
                img: t.img,
                saavnId: t.saavnId,
                isHybrid: true,
                hybridSource: 'JioSaavn 320k'
            }));
            if (tracks.length > 0) {
                window._hspMemCache[pl.id] = tracks;
                try {
                    localStorage.setItem(plCacheKey, JSON.stringify({ ts: Date.now(), tracks }));
                } catch (err) {
                    console.warn('localStorage FULL! Clearing old playlist caches...', err);
                    Object.keys(localStorage)
                        .filter(k => k.startsWith('am_pl_tracks_'))
                        .forEach(k => localStorage.removeItem(k));
                    try {
                        localStorage.setItem(plCacheKey, JSON.stringify({ ts: Date.now(), tracks }));
                    } catch (e2) {}
                }
                break;
            }
        } catch (e) {}
    }

    renderHspTracks(tracks);
}


function closeHomeSaavnPlaylist() {
    const page = document.getElementById('home-saavn-pl-page');
    const bg = document.getElementById('hsp-bg');
    if (!page) { if (bg) bg.remove(); return; }
    page.style.transform = 'translateX(100%)';
    setTimeout(() => { page.remove(); if (bg) bg.remove(); if (window.__amDockSnapshot) window.__amDockSnapshot(0); }, 320); /* DOCK SNAPSHOT LAYER FIX: wapas Home ka snapshot */
}

// Full History View (See All)
function showFullRecentList() {
    const container = document.getElementById('recent-played-container');
    container.innerHTML = `
        <div style="padding: 20px;">
            <div style="display:flex; align-items:center; gap:15px; margin-bottom:20px;">
                <i class="fas fa-chevron-left" onclick="renderHomeScreen()" style="font-size:20px; color:#ff3b30; cursor:pointer;"></i>
                <h2 style="margin:0;">Recently Played</h2>
            </div>
            <div id="full-recent-list"></div>
        </div>`;

    const listArea = document.getElementById('full-recent-list');
    recentPlayed.forEach(idx => {
        const s = playlist[idx];
        if (s) {
            const div = document.createElement('div');
            div.className = 'song-item';
            div.innerHTML = `
                <div class="song-info-container" onclick="loadSong(${idx})">
                    <img src="${s.img || defaultImg}" style="width:50px; height:50px; border-radius:6px;">
                    <div><h4>${s.name}</h4><p>${s.artist}</p></div>
                </div>`;
            listArea.appendChild(div);
        }
    });
}




/* =================  FINAL INITIALIZATION FIX ================= */
window.addEventListener('load', async () => {
    // 1. UI RESET
    document.querySelectorAll('.tab-content').forEach(screen => screen.style.display = 'none');
    document.getElementById('home-screen').style.display = 'block';
    
    document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
    const homeTab = document.getElementById('tab-home');
    if(homeTab) homeTab.classList.add('active');

    // 2. LOAD PERMANENT LIBRARY (Dropbox + Drive Unique Check)
    const savedDrive = JSON.parse(localStorage.getItem('my_drive_songs')) || [];
    
    // Sabse pehle current playlist ke saare names ka ek set bana lo (For Dropbox songs)
    let existingNames = new Set(playlist.map(p => p.name.toLowerCase().trim()));

    const _amTomb = (typeof amLoadTombstones === 'function') ? amLoadTombstones() : new Set();
    savedDrive.forEach(s => {
        if (_amTomb.has(`drive:${s.id}`)) return; /* NONCLOUD: removed Drive gaana wapas nahi */
        // Agar gaane ka naam pehle se playlist mein nahi hai (Dropbox songs included), tabhi add karo
        if(!existingNames.has(s.title.toLowerCase().trim())) {
            const driveEntry = { 
                "name": s.title, 
                "artist": s.artist, 
                "url": "", 
                "img": s.image, 
                "isDrive": true, 
                "driveId": s.id 
            };
            playlist.push(driveEntry);
            existingNames.add(s.title.toLowerCase().trim());

            const newIdx = playlist.length - 1;
            if(!userLibrary.songs.includes(newIdx)) userLibrary.songs.push(newIdx);
        }
    });

    // 3.  NATURE ENGINE SYNC (Ye piche 1000 Drive songs load karega)
    if (accessToken) {
        console.log(" Access Token Found: Syncing hidden Drive songs...");
        syncDriveLibrary(); 
    }

    // 4. FINAL RENDERING
    await renderPlaylist();       
    SongMindEngine.tagLibrary(playlist);
    renderHomeScreen();           
    renderLibraryContent('all');  

    // 5. PLAYER HIDE
    if(playerScreen) {
        playerScreen.style.display = 'none';
        playerScreen.classList.add('minimized');
    }
    const mini = document.getElementById('mini-player');
    /* MINI ALWAYS: init ke baad bhi mini dikhega — gaana ho to wahi,
       na ho to khali (Not Playing) state. */
    if (window.__amShowEmptyMini) window.__amShowEmptyMini();
    else if (mini) { mini.style.display = 'flex'; mini.style.opacity = '1'; mini.classList.remove('hidden'); }
});



window.addEventListener('online', () => renderPlaylist());
window.addEventListener('offline', () => renderPlaylist());

function formatTime(s) { let m = Math.floor(s / 60), sc = Math.floor(s % 60); return `${m}:${sc < 10 ? '0' + sc : sc}`; }


/**
 * Equalizer bars generate karne ka function
 */
function getPlayingAnimation() {
    return `
        <div class="playing-animation">
            <span></span>
            <span></span>
            <span></span>
        </div>`;
}
/* ================= PLAYLIST COVER & COLOR LOGIC ================= */

/**
 * 1. Playlist ki photo badalne aur save karne ke liye
 */
function uploadPlaylistCover(event, playlistName) {
    const file = event.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = function(e) {
            const newImg = e.target.result;
            
            // Andar cover area nahi hai (clean) — photo sirf library card par dikhegi,
            // andar poori playlist photo ke adaptive color se covered rahegi.
            
            // Library Object mein save karo
            if (!userLibrary.playlistThumbs) userLibrary.playlistThumbs = {};
            userLibrary.playlistThumbs[playlistName] = newImg;
            
            // Disk par permanent save karo
            saveLibraryToDisk();
            
            // Background color bhi update karo
            updatePlaylistAdaptiveColor(newImg);
            
            // Detail page par hi raho (purana code yahan list par phenk deta tha);
            // library card thumbnail wapas jaane par refresh ho jayega.
        };
        reader.readAsDataURL(file);
    }
}

/* ================= ADAPTIVE COLOR FIX (FULL SCREEN CONNECTED) ================= */
function updatePlaylistAdaptiveColor(imgSrc) {
    const applyGradient = (r, g, b) => {
        const topR = Math.floor(r * 0.65);
        const topG = Math.floor(g * 0.65);
        const topB = Math.floor(b * 0.65);
        const midR = Math.floor(r * 0.48);
        const midG = Math.floor(g * 0.48);
        const midB = Math.floor(b * 0.48);

        const fullGradient = `linear-gradient(180deg, rgb(${topR},${topG},${topB}) 0%, rgb(${midR},${midG},${midB}) 45%, rgb(${Math.floor(midR*0.78)},${Math.floor(midG*0.78)},${Math.floor(midB*0.78)}) 100%)`; /* puri playlist isi color se, neeche kala nahi */

        const solid = `rgb(${Math.floor(midR*0.78)},${Math.floor(midG*0.78)},${Math.floor(midB*0.78)})`;
        document.documentElement.style.setProperty('--pl-bg-color', solid);
        document.documentElement.style.setProperty('--pl-solid', solid);
        const hdr = document.getElementById('playlist-header-bg');
        if (hdr) hdr.style.setProperty('background', `linear-gradient(180deg, rgb(${topR},${topG},${topB}) 0%, rgb(${midR},${midG},${midB}) 55%, ${solid} 100%)`, 'important');

        const libScreen = document.getElementById('library-screen');
        const contentArea = document.getElementById('library-content-area');

        if (libScreen) {
            libScreen.style.removeProperty('min-height');
            libScreen.style.setProperty('background', solid, 'important');
        }
        if (contentArea) {
            contentArea.style.setProperty('background', 'transparent', 'important');
        }
    };

    const img = new Image();
    if (!imgSrc.startsWith('data:')) {
        img.crossOrigin = "Anonymous";
    }

    img.onload = function() {
        try {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            canvas.width = 10;
            canvas.height = 10;
            ctx.drawImage(img, 0, 0, 10, 10);
            const data = ctx.getImageData(2, 2, 6, 6).data;

            let bestR = 110, bestG = 55, bestB = 85, maxScore = -1;
            for (let i = 0; i < data.length; i += 4) {
                const r = data[i], g = data[i + 1], b = data[i + 2];
                const max = Math.max(r, g, b), min = Math.min(r, g, b);
                const saturation = max - min;
                const brightness = (r + g + b) / 3;
                if (brightness > 25 && brightness < 230) {
                    const score = saturation * 1.5 + brightness * 0.4;
                    if (score > maxScore) {
                        maxScore = score;
                        bestR = r; bestG = g; bestB = b;
                    }
                }
            }
            applyGradient(bestR, bestG, bestB);
        } catch (e) {
            applyGradient(110, 55, 85);
        }
    };

    img.onerror = function() {
        applyGradient(110, 55, 85);
    };

    img.src = imgSrc;
}



/* =================  LOCAL STORAGE ENGINE (V27 + PERSISTENT) ================= */

let musicDB;
const dbRequest = indexedDB.open("AppleMusicLocalDB", 1);

dbRequest.onupgradeneeded = (e) => {
    musicDB = e.target.result;
    if (!musicDB.objectStoreNames.contains("localSongs")) {
        musicDB.createObjectStore("localSongs", { keyPath: "id" });
    }
};

dbRequest.onsuccess = (e) => {
    musicDB = e.target.result;
    console.log(" Database Ready");
};

// 🟢 ASLI FILE IMPORT LOGIC (Bina Link ke kaam karega)
async function importLocalSong(input) {
    const file = input.files[0];
    if (!file) return;

    if(typeof showTempMessage === "function") showTempMessage(" Saving to Database...");

    const songName = file.name.replace(/\.[^/.]+$/, "");
    const songId = "local_" + Date.now();

    // 1. IndexedDB mein binary data save karo 
    const transaction = musicDB.transaction(["localSongs"], "readwrite");
    const store = transaction.objectStore("localSongs");
    store.put({ id: songId, data: file, name: songName });

    transaction.oncomplete = () => {
        // 2. Playlist Array mein metadata dalo
        const blobURL = URL.createObjectURL(file);
                const localEntry = {
            "name": songName,
            "artist": "Local Storage",
            "url": blobURL,
            "img": defaultImg,
            "isLocal": true,
            "localId": songId // 🟢 YE SABSE ZARURI LINE HAI
        };


        // 3. Playlist update aur turant play
        amClearTombstoneForSong(localEntry); /* NONCLOUD: explicit local import */
        playlist.unshift(localEntry);
        if (!Array.isArray(userLibrary.songs)) userLibrary.songs = [];
        if (!userLibrary.songs.includes(`local:${songId}`)) userLibrary.songs.unshift(`local:${songId}`);
        saveLibraryToDisk();
        savePlaylistToDisk();
                // 🟢 Forced Load Logic (V24.1 Fix)
        audio.src = blobURL; 
        loadSong(0); 
; 
        renderPlaylist();
        
        // Modal band karo agar khula ho
        const actionModal = document.getElementById('action-modal');
        if(actionModal) actionModal.style.display = 'none';
        
        if(typeof showTempMessage === "function") showTempMessage("Song Added Successfully! ");
    };
}

// 🟢 KILL LINK SYSTEM: Purane functions ko blank kar do taaki error na aaye
function openForm() { console.log("Link system is disabled."); }
function addNewSong() { console.log("Use Files instead."); }
// --- IMPORT MENU CONTROL ---

// Menu ko dikhane ke liye
function showImportMenu() {
    const menu = document.getElementById('import-menu-overlay');
    menu.style.display = 'flex';
    // Thoda delay taaki animation smooth dikhe
    setTimeout(() => {
        menu.style.opacity = '1';
    }, 10);
}

// Menu ko chhupane ke liye
function hideImportMenu() {
    const menu = document.getElementById('import-menu-overlay');
    menu.style.opacity = '0';
    setTimeout(() => {
        menu.style.display = 'none';
    }, 300); // CSS transition time ke barabar
}

// Background click karne par menu band ho jaye
window.onclick = function(event) {
    const menu = document.getElementById('import-menu-overlay');
    if (event.target == menu) {
        hideImportMenu();
    }
}

/* ============================================================
    MASTER CONTEXT MENU SYSTEM (FULL BLOCK)
   ============================================================ */

// 1. MAIN MENU OPENER
function openSongMenu(e, index) {
    e.stopPropagation();
    window.__menuTriggerLayer = 'browse';
    selectedMenuIndex = index;
    currentMenuIndex = index; 

    const menu = document.getElementById('song-options-menu');
    if (!menu) return;

    const x = e.clientX || (e.touches && e.touches[0].clientX);
    const y = e.clientY || (e.touches && e.touches[0].clientY);
    
        menu.style.display = 'block';
    applyPopupLayer(menu, 'browse', -1);
    menu.style.top = `${Math.min(y, window.innerHeight - 210)}px`;
    menu.style.left = `${Math.max(16, x - 160)}px`;

    const actionModal = document.getElementById('action-modal');
    applyPopupLayer(actionModal, 'browse');
    const plPromptModal = document.getElementById('playlist-name-modal');
    applyPopupLayer(plPromptModal, 'browse', 1);


    menu.innerHTML = `
        <div class="menu-item" onclick="handleMenuAddPlaylist()">
            <i class="fas fa-plus"></i> Add to Playlist
        </div>
        <div class="menu-item" onclick="document.getElementById('cover-upload').click(); document.getElementById('song-options-menu').style.display='none';">
            <i class="fas fa-image"></i> Change Cover Image
        </div>
        <div class="menu-item" onclick="handleDownload()">
            <i class="fas fa-download"></i> Download Offline
        </div>
        <div class="menu-item" onclick="setSongYtCanvas()">
            <i class="fas fa-film"></i> Set Video Canvas
        </div>
              <div class="menu-item" onclick="document.getElementById('song-options-menu').style.display='none'; enterMultiSelectMode(${index});">
            <i class="fas fa-check-circle"></i> Select Songs
        </div>
        <div class="menu-item" onclick="handleDeleteSong()" style="color: #ff453a; border-top: 1px solid rgba(255,255,255,0.1); margin-top: 5px; padding-top: 10px;">
            <i class="fas fa-trash"></i> Remove from Library
        </div>
    `;

    const song = playlist[index];
    if (song) updateMediaSession(song);
}

/* =================  MULTI-SELECT ENGINE ================= */
function enterMultiSelectMode(initialIndex = null) {
    isMultiSelectMode = true;
    selectedSongIndices.clear();
    if (initialIndex !== null && initialIndex !== undefined) {
        selectedSongIndices.add(initialIndex);
    }

    playlist.forEach((song, i) => {
        if (!song) return;
        const row = document.getElementById(`browse-row-${i}`);
        if (!row) return;

        const infoBox = row.querySelector('.song-info-container');
        if (infoBox && !infoBox.querySelector('.multi-select-check')) {
            const checkDiv = document.createElement('div');
            checkDiv.className = 'multi-select-check';
            checkDiv.style.cssText = 'margin-right: 12px; flex-shrink: 0; font-size: 20px; color: rgba(255,255,255,0.35);';
            checkDiv.innerHTML = '<i class="far fa-circle"></i>';
            infoBox.prepend(checkDiv);
        }

        const rightControls = row.children[1];
        if (rightControls) rightControls.style.display = 'none';

        applyRowSelectionUI(i);
    });

    updateMultiSelectBar();
}

function exitMultiSelectMode() {
    isMultiSelectMode = false;
    selectedSongIndices.clear();

    const bar = document.getElementById('multi-select-bar');
    if (bar) bar.remove();

    playlist.forEach((song, i) => {
        if (!song) return;
        const row = document.getElementById(`browse-row-${i}`);
        if (!row) return;

        row.style.background = '';
        row.style.borderRadius = '';

        const checkDiv = row.querySelector('.multi-select-check');
        if (checkDiv) checkDiv.remove();

        const rightControls = row.children[1];
        if (rightControls) rightControls.style.display = 'flex';
    });
}


function applyRowSelectionUI(index) {
    const row = document.getElementById(`browse-row-${index}`);
    if (!row) return;

    const isSelected = selectedSongIndices.has(index);
    row.style.background = isSelected ? "rgba(255, 59, 48, 0.14)" : "";
    row.style.borderRadius = isSelected ? "12px" : "";

    const iconWrap = row.querySelector('.song-info-container > div:first-child');
    const icon = iconWrap ? iconWrap.querySelector('i') : null;
    if (iconWrap && icon) {
        iconWrap.style.color = isSelected ? '#ff3b30' : 'rgba(255,255,255,0.35)';
        icon.className = isSelected ? 'fas fa-check-circle' : 'far fa-circle';
    }
}

function toggleSongSelection(index) {
    if (selectedSongIndices.has(index)) {
        selectedSongIndices.delete(index);
    } else {
        selectedSongIndices.add(index);
    }
    applyRowSelectionUI(index);
    updateMultiSelectBar();
}

function toggleSelectAllSongs() {
    const selectAll = selectedSongIndices.size !== playlist.length;
    selectedSongIndices.clear();
    playlist.forEach((s, i) => {
        if (!s) return;
        if (selectAll) selectedSongIndices.add(i);
        applyRowSelectionUI(i);
    });
    updateMultiSelectBar();
}


function updateMultiSelectBar() {
    let bar = document.getElementById('multi-select-bar');
    if (!isMultiSelectMode) {
        if (bar) bar.remove();
        return;
    }

    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'multi-select-bar';
                const miniPlayer = document.getElementById('mini-player');
        const hasMiniPlayer = miniPlayer && miniPlayer.style.display !== 'none' && miniPlayer.offsetHeight > 0;
        const bottomOffset = hasMiniPlayer ? '162px' : '92px';

        bar.style.cssText = `
            position: fixed;
            bottom: ${bottomOffset};
            left: 14px;
            right: 14px;
            padding: 12px 14px;
            background: linear-gradient(145deg, rgba(28,28,32,0.88) 0%, rgba(18,18,22,0.82) 100%);
            backdrop-filter: blur(22px) saturate(180%);
            -webkit-backdrop-filter: blur(22px) saturate(180%);
            border: 1px solid rgba(255,255,255,0.22);
            border-radius: 22px;
            box-shadow: 0 18px 40px rgba(0,0,0,0.75);
            z-index: 99998;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        `;
        document.body.appendChild(bar);
    }


    const count = selectedSongIndices.size;
    const allSelected = count === playlist.length && count > 0;

    bar.innerHTML = `
        <div style="display: flex; align-items: center; gap: 8px;">
            <button onclick="exitMultiSelectMode()" style="background: rgba(255,255,255,0.12); border: none; color: white; padding: 8px 12px; border-radius: 14px; font-size: 12.5px; font-weight: 600; cursor: pointer;">Cancel</button>
            <button onclick="toggleSelectAllSongs()" style="background: rgba(255,255,255,0.12); border: none; color: #0a84ff; padding: 8px 11px; border-radius: 14px; font-size: 12.5px; font-weight: 600; cursor: pointer;">${allSelected ? 'None' : 'All'} (${count})</button>
        </div>
        <div style="display: flex; align-items: center; gap: 8px;">
            <button onclick="bulkAddToPlaylist()" ${count === 0 ? 'disabled' : ''} style="background: #ffffff; border: none; color: #000; padding: 8px 13px; border-radius: 14px; font-size: 12.5px; font-weight: 700; cursor: pointer; opacity: ${count === 0 ? '0.4' : '1'};">
                + Playlist
            </button>
            <button onclick="bulkDeleteFromLibrary()" ${count === 0 ? 'disabled' : ''} style="background: rgba(255,59,48,0.22); border: 0.5px solid rgba(255,59,48,0.45); color: #ff453a; padding: 8px 12px; border-radius: 14px; font-size: 12.5px; font-weight: 700; cursor: pointer; opacity: ${count === 0 ? '0.4' : '1'};">
                <i class="fas fa-trash-alt"></i>
            </button>
        </div>
    `;
}

function bulkAddToPlaylist() {
    if (selectedSongIndices.size === 0) return;
    handleMenuAddPlaylist([...selectedSongIndices]);
}

async function bulkDeleteFromLibrary() {
    const indices = [...selectedSongIndices].sort((a, b) => b - a);
    if (indices.length === 0) return;

    if (!confirm(`Remove ${indices.length} selected songs from library?`)) return;

    let savedDrive = JSON.parse(localStorage.getItem('my_drive_songs')) || [];
    const currentSongKey = playlist[currentIndex] ? getSongKey(playlist[currentIndex]) : null;
    const deletedKeys = new Set();

    indices.forEach(idx => {
        const song = playlist[idx];
        if (!song) return;

        const key = getSongKey(song);
        if (key) deletedKeys.add(key);

        if (song.isLocal && song.localId && typeof musicDB !== 'undefined') {
            try {
                const tx = musicDB.transaction(["localSongs"], "readwrite");
                tx.objectStore("localSongs").delete(song.localId);
            } catch (err) {}
        }
        if (song.isDrive && song.driveId) {
            savedDrive = savedDrive.filter(s => s.id !== song.driveId);
        }
        playlist.splice(idx, 1);
    });

    // UserLibrary playlists aur favourites se bhi deleted gaane saaf karo
    if (typeof userLibrary !== 'undefined') {
        if (Array.isArray(userLibrary.songs)) {
            userLibrary.songs = userLibrary.songs.filter(k => !deletedKeys.has(k));
        }
        if (Array.isArray(userLibrary.favourites)) {
            userLibrary.favourites = userLibrary.favourites.filter(k => !deletedKeys.has(k));
        }
        if (userLibrary.playlists) {
            Object.keys(userLibrary.playlists).forEach(pl => {
                userLibrary.playlists[pl] = userLibrary.playlists[pl].filter(k => !deletedKeys.has(k));
            });
        }
        if (typeof saveLibraryToDisk === "function") saveLibraryToDisk();
    }

    localStorage.setItem('my_drive_songs', JSON.stringify(savedDrive));
    savePlaylistToDisk();

    // Current playing song ka index sync rakho taaki player hang na ho
    if (playlist.length === 0) {
        currentIndex = 0;
        if (audio) { audio.pause(); audio.src = ""; }
    } else if (currentSongKey) {
        const newIdx = playlist.findIndex(s => s && getSongKey(s) === currentSongKey);
        if (newIdx !== -1) {
            currentIndex = newIdx;
        } else {
            currentIndex = Math.min(currentIndex, playlist.length - 1);
            loadSong(currentIndex);
        }
    }

    isMultiSelectMode = false;
    selectedSongIndices.clear();
    const bar = document.getElementById('multi-select-bar');
    if (bar) bar.remove();

    await renderPlaylist();
    if (typeof renderHomeScreen === "function") renderHomeScreen();
    showTempMessage(` Removed ${indices.length} songs`);
}


// 2. DELETE ENGINE
async function handleDeleteSong() {
    document.getElementById('song-options-menu').style.display = 'none';
    if (currentMenuIndex === null || currentMenuIndex === undefined) return;
    
    const song = playlist[currentMenuIndex];
    if (confirm(`Bhai, "${song.name}" ko library se nikal du?`)) {
        if (song.isLocal && song.localId) {
            const transaction = musicDB.transaction(["localSongs"], "readwrite");
            transaction.objectStore("localSongs").delete(song.localId);
        }
        if (song.isDrive) {
            let savedSongs = JSON.parse(localStorage.getItem('my_drive_songs')) || [];
            savedSongs = savedSongs.filter(s => s.id !== song.driveId);
            localStorage.setItem('my_drive_songs', JSON.stringify(savedSongs));
        }
        playlist.splice(currentMenuIndex, 1);
        savePlaylistToDisk();
        renderPlaylist();
        if(typeof renderHomeScreen === "function") renderHomeScreen();
        showTempMessage(" Removed from Library");
        currentMenuIndex = null;
    }
}

// 3. CHANGE COVER ENGINE (Gallery Upload)
const coverUploadInput = document.getElementById('cover-upload');
if(coverUploadInput) {
    coverUploadInput.addEventListener('change', function(e) {
        const file = e.target.files[0];
        // currentMenuIndex ka use kar rahe hain taaki usi gaane ka cover badle jiska menu khula tha
        let targetIndex = (selectedMenuIndex !== null) ? selectedMenuIndex : currentIndex;

        if (file && playlist[targetIndex]) {
            const reader = new FileReader();
            reader.onload = (ev) => {
                const newImgData = ev.target.result;
                
                // Playlist Update
                playlist[targetIndex].img = newImgData;
                
                // Agar yahi gaana abhi baj raha hai, toh Player UI bhi update karo
                if (targetIndex === currentIndex) {
                    if(mainImg) mainImg.src = newImgData;
                    const miniImg = document.getElementById('mini-img');
                    if(miniImg) miniImg.src = newImgData;
                    updatePlayerAdaptiveColor(newImgData);
                }

                savePlaylistToDisk();
                renderPlaylist();
                if(typeof renderHomeScreen === "function") renderHomeScreen();
                showTempMessage(" Cover Updated");
            };
            reader.readAsDataURL(file);
        }
    });
}

// 4. LOCK SCREEN BRANDING
/* =================  LOCK SCREEN CONTROLS & BRANDING ================= */
async function updateMediaSession(s) {
    if (!('mediaSession' in navigator)) return;

    const getBrandedImg = (imgSrc) => {
        return new Promise((resolve) => {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            const img = new Image();
            img.crossOrigin = "Anonymous";
            img.src = imgSrc;
            img.onload = () => {
                canvas.width = 1000; canvas.height = 1000;
                ctx.drawImage(img, 0, 0, 1000, 1000);
                ctx.fillStyle = "rgba(0,0,0,0.5)";
                ctx.roundRect(750, 40, 210, 60, 30); ctx.fill();
                ctx.fillStyle = "white"; ctx.font = "bold 40px sans-serif";
                ctx.fillText(" Music", 780, 82);
                resolve(canvas.toDataURL("image/jpeg", 0.8));
            };
            img.onerror = () => resolve(imgSrc);
        });
    };

    const brandedCover = await getBrandedImg(s.img || defaultImg);

    // 1. Metadata Set
    navigator.mediaSession.metadata = new MediaMetadata({
        title: s.name,
        artist: s.artist,
        album: " Music",
        artwork: [{ src: brandedCover, sizes: '512x512', type: 'image/jpeg' }]
    });

    // 2. 🟢 ACTION HANDLERS: Next & Prev enforce karo (Isse 10s buttons hat jayenge)
    navigator.mediaSession.setActionHandler('play', () => togglePlay());
    navigator.mediaSession.setActionHandler('pause', () => togglePlay());
    navigator.mediaSession.setActionHandler('previoustrack', () => prevSong());
    navigator.mediaSession.setActionHandler('nexttrack', () => nextSong());

    // Seek buttons ko explicit null kar do taaki iOS 10s forward/rewind render na kare
    try {
        navigator.mediaSession.setActionHandler('seekbackward', null);
        navigator.mediaSession.setActionHandler('seekforward', null);
    } catch (e) {}
}


// --- LYRICS ENGINE START ---

let currentLyrics = []; // Ye lyrics ka data yaad rakhega

let offlineLyricsVault = JSON.parse(localStorage.getItem('offline_lyrics_vault_v1') || '{}');

function getLyricsCacheKey(artist, title) {
    return `${(title || '').toLowerCase().trim()}__${(artist || '').toLowerCase().trim()}`;
}

async function fetchJioSaavnLyrics(saavnId, title, artist) {
    let targetId = saavnId;

    // Agar song ke paas saavnId nahi hai (Cloudinary / Drive), toh search karke ID nikalo
    if (!targetId && typeof searchJioSaavnTracks === 'function') {
        const q = `${title || ''} ${(artist || '').split(',')[0]}`.trim();
        const matches = await searchJioSaavnTracks(q, 2).catch(() => []);
        if (matches[0]?.saavnId) targetId = matches[0].saavnId;
    }
    if (!targetId) return null;

    const mirrors = Array.isArray(SAAVN_MIRRORS) ? SAAVN_MIRRORS : ['https://saavn.sumit.co/api/search/songs'];
    for (const base of mirrors) {
        try {
            const root = base.replace('/search/songs', '');
            const json = await fetchJsonWithTimeout(`${root}/songs/${encodeURIComponent(targetId)}/lyrics`, 4500);
            const rawLyrics = json?.data?.lyrics || json?.lyrics || '';
            if (rawLyrics && typeof rawLyrics === 'string' && rawLyrics.trim().length > 10) {
                // HTML <br> tags ko clean newlines mein badlo
                return rawLyrics
                    .replace(/<br\s*\/?>/gi, '\n')
                    .replace(/<[^>]+>/g, '')
                    .trim();
            }
        } catch (e) {}
    }
    return null;
}

async function fetchAndSaveLyricsOffline(artist, title, saavnId = '') {
    const key = getLyricsCacheKey(artist, title);
    if (offlineLyricsVault[key]) return offlineLyricsVault[key];

    const cleanArtist = (artist || '').split(',')[0].split('&')[0].trim();
    const cleanTitle = (title || '').split('(')[0].split('-')[0].trim();

    // 1. Pehle LRCLIB try karo (Synced LRC lyrics ke liye)
    try {
        const res = await fetch(`https://lrclib.net/api/search?artist_name=${encodeURIComponent(cleanArtist)}&track_name=${encodeURIComponent(cleanTitle)}`);
        const data = await res.json();

        if (Array.isArray(data) && data.length > 0) {
            const track = data.find(t => t.syncedLyrics) || data[0];
            const savedData = {
                syncedLyrics: track.syncedLyrics || null,
                plainLyrics: track.plainLyrics || null,
                source: 'LRCLIB'
            };
            if (savedData.syncedLyrics || savedData.plainLyrics) {
                offlineLyricsVault[key] = savedData;
                localStorage.setItem('offline_lyrics_vault_v1', JSON.stringify(offlineLyricsVault));
                return savedData;
            }
        }
    } catch (e) {}

    // 2. Fallback: JioSaavn se plain lyrics uthao
    const saavnPlain = await fetchJioSaavnLyrics(saavnId, cleanTitle, cleanArtist);
    if (saavnPlain) {
        const savedData = {
            syncedLyrics: null,
            plainLyrics: saavnPlain,
            source: 'JioSaavn'
        };
        offlineLyricsVault[key] = savedData;
        localStorage.setItem('offline_lyrics_vault_v1', JSON.stringify(offlineLyricsVault));
        return savedData;
    }

    return null;
}

let __lyricsRequestSeq = 0;

function renderPlainLyrics(plain) {
    const scroller = document.getElementById('lyrics-scroller');
    const view = document.getElementById('synced-lyrics-view');
    if (!scroller) return;
    currentLyrics = [];
    if (typeof resetLyricsScrollState === 'function') resetLyricsScrollState();
    scroller.innerHTML = '';
    scroller.classList.add('plain-lyrics');
    if (view) view.classList.add('plain-lyrics-mode');
    String(plain || '').split('\n').map(l => l.trim()).filter(Boolean).forEach(text => {
        const p = document.createElement('p');
        p.className = 'lyric-line plain-line';
        p.textContent = text;
        scroller.appendChild(p);
    });
    if (view) view.scrollTop = 0;
}

function clearLyricsView(message) {
    const scroller = document.getElementById('lyrics-scroller');
    const view = document.getElementById('synced-lyrics-view');
    currentLyrics = [];
    if (typeof resetLyricsScrollState === 'function') resetLyricsScrollState();
    if (scroller) {
        scroller.classList.remove('plain-lyrics');
        scroller.innerHTML = '';
        if (message) {
            const p = document.createElement('p');
            p.className = 'lyric-line active';
            p.textContent = message;
            scroller.appendChild(p);
        }
    }
    if (view) { view.classList.remove('plain-lyrics-mode'); view.scrollTop = 0; }
}

async function fetchSyncedLyrics(artist, title) {
    const scroller = document.getElementById('lyrics-scroller');
    if (!scroller) return;

    const seq = ++__lyricsRequestSeq;
    const key = getLyricsCacheKey(artist, title);

    // Purane gaane ki lyrics turant saaf karo, overlap na ho
    clearLyricsView('Searching lyrics...');

    if (offlineLyricsVault[key]) {
        const cached = offlineLyricsVault[key];
        if (cached.syncedLyrics) { parseLRC(cached.syncedLyrics); return; }
        if (cached.plainLyrics) { renderPlainLyrics(cached.plainLyrics); return; }
    }

    try {
        const active = (typeof getCurrentlyPlayingSong === 'function') ? getCurrentlyPlayingSong() : null;
        const fetched = await fetchAndSaveLyricsOffline(artist, title, active?.saavnId || '');
        if (seq !== __lyricsRequestSeq) return; // gaana badal gaya, purana result mat lagao
        if (fetched?.syncedLyrics) parseLRC(fetched.syncedLyrics);
        else if (fetched?.plainLyrics) renderPlainLyrics(fetched.plainLyrics);
        else clearLyricsView('Lyrics not found');
    } catch (err) {
        if (seq !== __lyricsRequestSeq) return;
        console.error("Lyrics Error:", err);
        clearLyricsView('Offline - Lyrics not saved');
    }
}

function parseLRC(lrcContent) {
    currentLyrics = [];
    const lines = lrcContent.split('\n');
    const scroller = document.getElementById('lyrics-scroller');
    const view = document.getElementById('synced-lyrics-view');
    scroller.innerHTML = '';
    scroller.classList.remove('plain-lyrics');
    if (view) view.classList.remove('plain-lyrics-mode');
    if (typeof resetLyricsScrollState === 'function') resetLyricsScrollState();
    lines.forEach((line, index) => {
        const match = line.match(/\[(\d+):(\d+\.\d+)\](.*)/);
        if (match) {
            const time = parseInt(match[1]) * 60 + parseFloat(match[2]);
            const text = match[3].trim();
            if (text) {
                currentLyrics.push({ time, text, index });
                const p = document.createElement('p');
                p.className = 'lyric-line';
                p.id = `line-${index}`;
                p.innerText = text;
                scroller.appendChild(p);
            }
        }
    });
}
// --- LYRICS ENGINE END ---



/* ============================================================
    APPLE MUSIC CLOUD DRIVE (TOTAL SYSTEM)
   ============================================================ */

const CLOUD_NAME = "dh7lsxevl";
const CLOUD_DRIVE_KEY = "646399182392767"; 

// 1. PANEL CONTROLS (Open/Close)
function openCloudPanel() {
    const panel = document.getElementById('cloud-panel');
    const overlay = document.getElementById('panel-overlay');
    if(panel && overlay) {
        panel.style.bottom = "0";
        overlay.style.display = "block";
    }
}

function closeCloudPanel() {
    const panel = document.getElementById('cloud-panel');
    const overlay = document.getElementById('panel-overlay');
    if(panel && overlay) {
        panel.style.bottom = "-100%";
        overlay.style.display = "none";
    }
}


// 4. UI RENDERER (Apple Style)
function renderCloudItem(song) {
    const list = document.getElementById('cloud-songs-list');
    const li = document.createElement('li');
    li.style = "display: flex; align-items: center; padding: 15px; background: rgba(255,255,255,0.05); border-radius: 18px; margin-bottom: 12px; cursor: pointer; transition: 0.3s; border: 1px solid rgba(255,255,255,0.05);";
    
    li.innerHTML = `
        <img src="${song.img}" style="width: 55px; height: 55px; border-radius: 12px; margin-right: 15px; object-fit: cover;">
        <div style="flex: 1; text-align: left;">
            <div style="font-weight: 600; font-size: 14px; color: white;">${song.name}</div>
            <div style="font-size: 11px; color: #8e8e93;">${song.artist}</div>
        </div>
        <div style="background: #3448C5; width: 30px; height: 30px; border-radius: 50%; display: flex; justify-content: center; align-items: center;">
            <i class="fas fa-play" style="font-size: 10px; color: white;"></i>
        </div>
    `;

    li.onclick = () => {
        if(typeof playlist !== 'undefined') {
            playlist.unshift(song); 
            currentSongIndex = 0;
            loadSong(currentSongIndex);
            if(typeof togglePlay === 'function' && !isPlaying) togglePlay();
            closeCloudPanel();
        }
    };

    list.appendChild(li);
}
/* ============================================================ */

/* ==========================================================================
    SONG MIND AI — AUTONOMOUS HYBRID BRAIN (270+ WORDS + WEB AUTO-LEARNER)
   ========================================================================== */
const SongMindEngine = (() => {
  const CACHE_KEY = 'am_song_mind_tags_v1';
  const LEARNED_KEY = 'am_song_mind_learned_v1';

  let tagCache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
  let learnedMemory = JSON.parse(localStorage.getItem(LEARNED_KEY) || '{}');
  let smartHistory = new Set();

  const PRE_TRAINED = {
    Sad: [
      'sad', 'heartbreak', 'broken', 'tears', 'cry', 'crying', 'cried', 'pain', 'painful', 'alone', 'lonely',
      'loneliness', 'miss', 'missing', 'missed', 'hurt', 'hurting', 'grief', 'sorrow', 'regret', 'empty',
      'goodbye', 'farewell', 'separation', 'memories', 'betray', 'betrayal', 'cheat', 'cheated', 'unfaithful',
      'lies', 'liar', 'false', 'fade', 'faded', 'cold', 'scars', 'bleed', 'bleeding', 'leave', 'left', 'gone',
      'dard', 'aansu', 'ashq', 'rona', 'roya', 'tanhai', 'tanha', 'zakhm', 'zakhmi', 'khamoshi', 'alvida',
      'adhura', 'adhoori', 'majboor', 'gum', 'gham', 'bichhad', 'judai', 'bewafa', 'dhokha', 'yaad', 'sataya',
      'chaahunga', 'toota', 'toote', 'bhula', 'ruswa', 'tadap', 'intezaar', 'khatam', 'haar', 'thak',
      'hanju', 'rusya', 'ghata', 'kalla', 'kalli', 'tutt', 'tutteya', 'chhad', 'chhadgi', 'todya', 'taras',
      'chodgi', 'modgi', 'nishani', 'jhunti', 'kasam', 'zehr', 'zeher', 'pile', 'falani', 'bairan', 'marjani',
      'rog', 'vichoda', 'dukh', 'dukhi', 'pachtawa', 'ronde', 'bharam', 'dhokhebaaz',
      'दर्द', 'आंसू', 'तन्हाई', 'जुदाई', 'बेवफा', 'धोखा', 'याद', 'रोया', 'अधूरा', 'बैरन', 'गम', 'तोड्या', 'फलाणी', 'जहर', 'थक', 'खत्म'
    ],
    Love: [
      'love', 'loving', 'loved', 'romantic', 'romance', 'darling', 'sweetheart', 'soulmate', 'forever',
      'adore', 'kiss', 'kissing', 'hug', 'hugged', 'beautiful', 'gorgeous', 'angel', 'crush', 'affection',
      'marry', 'married', 'wedding', 'bride', 'groom', 'hold', 'together', 'belong', 'destiny', 'heaven',
      'ishq', 'pyar', 'pyaar', 'mohabbat', 'dil', 'jaan', 'jaanu', 'sanam', 'saiyaan', 'naina', 'nazar',
      'sajna', 'sajni', 'humsafar', 'mahboob', 'mehbooba', 'ashiq', 'aashiqui', 'deewana', 'deewani',
      'khwab', 'baahon', 'saath', 'saathi', 'rooh', 'husn', 'ada', 'muskaan', 'chehra', 'jodi', 'chahat',
      'dhadkan', 'saans', 'ibadat', 'chand', 'chaand', 'sitara', 'dilbar', 'akhiyan', 'chann', 'sohniye',
      'sohna', 'mahiya', 'mahi', 'supna', 'laado', 'gori', 'chundadi', 'ranjha', 'heer', 'mutiyar',
      'phulkari', 'kangana', 'jhanjar', 'bhabhi', 'byah', 'diljani', 'sajjan', 'mehndi', 'sindoor',
      'प्यार', 'इश्क़', 'इश्क', 'मोहब्बत', 'दिल', 'जान', 'सनम', 'सजना', 'लाडो', 'गोरी', 'नज़र', 'चाँद', 'ख्वाब', 'धड़कन'
    ],
    Party: [
      'party', 'dance', 'dancing', 'danced', 'club', 'clubbing', 'dj', 'remix', 'disco', 'drink', 'drinking',
      'drinks', 'alcohol', 'liquor', 'bottle', 'bottles', 'drunk', 'hangover', 'weekend', 'saturday', 'friday',
      'floor', 'dancefloor', 'celebrate', 'celebration', 'bass', 'groove', 'vibe', 'vibes', 'shots', 'champagne',
      'whiskey', 'vodka', 'tequila', 'beer', 'cheers', 'lit', 'banger', 'rhythm',
      'nach', 'naach', 'nachle', 'daaru', 'daru', 'peg', 'theka', 'sharab', 'sharaab', 'nasha', 'nashe',
      'speaker', 'thumka', 'chalti', 'kamariya', 'jawaani', 'latka', 'jhatka', 'masti', 'hungama', 'nakhra',
      'mehfil', 'dhol', 'dholak', 'shor', 'dhamaal', 'patola', 'chikni', 'ghungroo',
      'bhangra', 'patiala', 'nacch', 'gidha', 'giddha', 'lalkara', 'boli', 'boliyan', 'laung', 'botal', 'jashn',
      'नाच', 'दारू', 'शराब', 'नशा', 'मस्ती', 'जवानी', 'कमरिया', 'ठुमका', 'झटका', 'धमाल', 'महफिल', 'बोतल', 'जश्न'
    ],
    Aura: [
      'king', 'kings', 'boss', 'power', 'powerful', 'empire', 'throne', 'crown', 'mafia', 'gang', 'gangster',
      'weapon', 'weapons', 'gun', 'guns', 'rifle', 'bullet', 'bullets', 'car', 'cars', 'enemy', 'enemies',
      'haters', 'fear', 'feared', 'respect', 'attitude', 'swag', 'flex', 'hustle', 'grind', 'legend', 'legendary',
      'dominance', 'dominant', 'brotherhood', 'rules', 'ruler', 'outlaw', 'savage', 'beast', 'alpha', 'unstoppable',
      'money', 'cash', 'millions', 'loyal', 'loyalty', 'blood', 'war', 'warrior', 'victory', 'champ',
      'yaar', 'yaari', 'yaaran', 'beli', 'vairi', 'asla', 'aslaa', 'gaddi', 'gaddiyan', 'thar', 'fortuner',
      'shonk', 'rutba', 'anakh', 'mucch', 'kundi', 'pind', 'ghoda', 'karobaar', 'khauf', 'dabang', 'dabangg',
      'sarkar', 'jatt', 'jaat', 'jaatni', 'sher', 'badmash', 'badmashi', 'hooter', 'awara', 'system', 'systumm',
      'dunali', 'velly', 'raula', 'rob', 'rohb', 'kaafila', 'shikaar', 'kabze', 'choudhar', 'kalesh', 'bahmani',
      'avastha', 'tashan', 'aukad', 'aukaat', 'khatarnak', 'gunda', 'raj', 'raja', 'baap', 'sheran', 'zidd',
      'यार', 'यारी', 'असला', 'बदमाश', 'बदमाशी', 'चौधर', 'खौफ', 'सरकार', 'रुतबा', 'शेर', 'कब्जे', 'टशन', 'औकात', 'सिस्टम'
    ]
  };

  const KNOWN_SET = new Set(Object.values(PRE_TRAINED).flat().map(w => w.toLowerCase()));

  function saveState() {
    localStorage.setItem(CACHE_KEY, JSON.stringify(tagCache));
    localStorage.setItem(LEARNED_KEY, JSON.stringify(learnedMemory));
  }

  function makeKey(song) {
    if (!song) return '';
    return `${(song.name || '').toLowerCase().trim()}__${(song.artist || '').toLowerCase().trim()}`;
  }

  async function fetchTimeout(url, ms = 2200) {
    const ctrl = new AbortController();
    const id = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      clearTimeout(id);
      return res;
    } catch (e) {
      clearTimeout(id);
      throw e;
    }
  }

  function cleanNoise(txt) {
    if (!txt) return '';
    return txt
      .split(/\r?\n/)
      .filter(l => !/play this beat|on the beat|music by|lyrics by|composed by|directed by|copyright/i.test(l))
      .join(' ')
      .replace(/play this beat/gi, '')
      .trim();
  }

  async function fetchFastLyrics(title, artist) {
    const cleanTitle = title.replace(/[’‘]/g, "'").replace(/\(.*?\)|\[.*?\]|- From.*$/gi, '').trim();
    const tokens = artist.toLowerCase().split(/,|&|feat\.|ft\.|\|/i).map(x => x.trim()).filter(x => x.length >= 3);
    const primary = tokens[0] || '';

    const p1 = fetchTimeout(`https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(primary)}`)
      .then(r => r.json())
      .then(list => {
        if (!Array.isArray(list)) return '';
        const m = list.find(x => (x.plainLyrics || x.syncedLyrics) && tokens.some(tok => (x.artistName || '').toLowerCase().includes(tok)));
        return m ? cleanNoise(m.plainLyrics || m.syncedLyrics).slice(0, 1500) : '';
      }).catch(() => '');

    const p2 = fetchTimeout(`https://api.lyrics.ovh/v1/${encodeURIComponent(primary)}/${encodeURIComponent(cleanTitle)}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => d?.lyrics ? cleanNoise(d.lyrics).slice(0, 1500) : '')
      .catch(() => '');

    const [r1, r2] = await Promise.all([p1, p2]);
    return r1 || r2 || '';
  }

  function scoreText(title, combinedText) {
    const text = combinedText.toLowerCase().replace(/[’‘]/g, "'");
    const scores = { Love: 0, Sad: 0, Party: 0, Aura: 0 };

    const rules = [
      { rx: /\b(i'm done|im done|done with|had enough|tired of|sick of|give up|walk away|let go|move on|over you|exhausted)\b/g, mood: 'Sad', pts: 15 },
      { rx: /\b(not like|ain't like|never like|nothing like|different breed|my level)\b/g, mood: 'Aura', pts: 14 },
      { rx: /\b(broke my heart|broken heart|todya dil|dil tod|fake love|no love|left me|false promise)\b/g, mood: 'Sad', pts: 14 }
    ];

    rules.forEach(r => {
      if (r.rx.test(text)) {
        scores[r.mood] += r.pts;
        scores.Love -= 6;
      }
    });

    Object.entries(PRE_TRAINED).forEach(([mood, list]) => {
      list.forEach(w => {
        if (/[\u0900-\u097F]/.test(w)) {
          if (text.includes(w)) scores[mood] += 4.5;
        } else {
          const m = text.match(new RegExp(`\\b${w}\\b`, 'g'));
          if (m) scores[mood] += Math.min(m.length, 5) * 2.4 + (title.toLowerCase().includes(w) ? 3.5 : 0);
        }
      });
    });

    Object.entries(learnedMemory).forEach(([word, meaning]) => {
      if (text.includes(word)) {
        Object.entries(PRE_TRAINED).forEach(([mood, list]) => {
          if (list.some(k => meaning.includes(k))) scores[mood] += 3;
        });
      }
    });

    if (scores.Sad >= 11 && scores.Love > 0) scores.Love = Math.round(scores.Love * 0.35);
    return scores;
  }

  async function deepLearnFromWeb(title, artist, lyrics) {
    const cleanTitle = title.replace(/[’‘]/g, "'").replace(/\(.*?\)|\[.*?\]|- From.*$/gi, '').trim();
    const primary = artist.split(/,|&|feat\.|ft\./i)[0].trim();
    let webSnippet = '';

    try {
      const q = `"${cleanTitle}" "${primary}" song lyrics meaning`;
      const res = await fetchTimeout(`https://api.allorigins.win/get?url=${encodeURIComponent(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`)}`, 2500);
      if (res.ok) {
        const j = await res.json();
        const doc = new DOMParser().parseFromString(j.contents || '', 'text/html');
        webSnippet = Array.from(doc.querySelectorAll('.result__snippet')).map(e => e.textContent.trim()).slice(0, 3).join(' ');
      }
    } catch (e) {}

    const blob = `${title} ${lyrics} ${webSnippet}`.trim();
    let translated = '';
    if (blob.length > 3) {
      try {
        const tRes = await fetchTimeout(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=${encodeURIComponent(blob.slice(0, 750))}`, 2200);
        if (tRes.ok) {
          const tData = await tRes.json();
          if (Array.isArray(tData?.[0])) translated = tData[0].map(s => s[0] || '').join(' ');
        }
      } catch (e) {}
    }

    const stop = new Set(['that', 'this', 'with', 'from', 'your', 'have', 'they', 'will', 'what', 'when', 'where', 'there', 'their', 'about', 'would', 'could', 'into', 'just', 'like', 'know', 'want', 'make', 'time', 'song', 'lyrics', 'official', 'video', 'music', 'feat', 'remix']);
    const unknowns = blob.toLowerCase().replace(/[^a-z\u0900-\u097F\s]/g, ' ').split(/\s+/)
      .filter(w => w.length >= 4 && !stop.has(w) && !KNOWN_SET.has(w) && !learnedMemory[w]);

    const freq = {};
    unknowns.forEach(w => { freq[w] = (freq[w] || 0) + 1; });
    const top3 = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]);

    for (const w of top3) {
      try {
        const wRes = await fetchTimeout(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=${encodeURIComponent(w)}`, 1800);
        if (wRes.ok) {
          const wData = await wRes.json();
          const mean = (wData?.[0]?.[0]?.[0] || '').toLowerCase().trim();
          if (mean && mean !== w) learnedMemory[w] = mean;
        }
      } catch (e) {}
    }

    return `${webSnippet} ${translated}`;
  }

  async function classifySong(song) {
    if (!song) return { language: 'Bollywood', mood: 'Love' };
    const key = makeKey(song);
    if (tagCache[key]) {
      song.aiLanguage = tagCache[key].language;
      song.aiMood = tagCache[key].mood;
      return tagCache[key];
    }

    const title = song.name || '';
    const artist = song.artist || '';
    const lyrics = await fetchFastLyrics(title, artist);
    let fullText = `${title} ${artist} ${lyrics}`;
    let scores = scoreText(title, fullText);

    const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
    if (!(sorted[0][1] >= 7 && (sorted[0][1] - sorted[1][1]) >= 3)) {
      const extra = await deepLearnFromWeb(title, artist, lyrics);
      fullText += ` ${extra}`;
      scores = scoreText(title, fullText);
    }

    const low = fullText.toLowerCase();
    let language = 'Bollywood';
    const hr = ['haryanvi', 'tanne', 'manne', 'chhora', 'chhori', 'ghana', 'bhola', 'jaat', 'falani', 'laado', 'bairan', 'nimana', 'aala', 'aali', 'todya', 'chodgi', 'modgi', 'kalesh', 'avastha', 'sonipat', 'pabra', 'masoom sharma', 'amanraj gill', 'bintu pabra'].filter(w => low.includes(w)).length;
    const pb = ['punjabi', 'tenu', 'mainu', 'assi', 'tussi', 'vich', 'naal', 'kudi', 'mundeya', 'gabru', 'jatt', 'jatti', 'sohniye', 'akhiyan', 'hanju', 'pind', 'gallan', 'kinna', 'panu', 'aujla', 'bhullar', 'randhawa', 'dosanjh', 'jordan sandhu'].filter(w => low.includes(w)).length;

    if (hr > 0 && hr >= pb) language = 'Haryanvi';
    else if (pb > 0) language = 'Punjabi';
    else if (!/[\u0900-\u097F]/.test(lyrics) && !['ishq', 'pyar', 'dil', 'jaan', 'yaar', 'dard', 'mohabbat', 'tere', 'kaho'].some(w => low.includes(w))) language = 'English';

    let mood = 'Love';
    let best = -999;
    ['Love', 'Sad', 'Party', 'Aura'].forEach(m => {
      if (scores[m] > best) { best = scores[m]; mood = m; }
    });

    const result = { language, mood };
    song.aiLanguage = language;
    song.aiMood = mood;
    tagCache[key] = result;
    saveState();
    return result;
  }

  function getCachedOrInstant(song) {
    if (!song) return { language: 'Bollywood', mood: 'Love' };
    if (song.aiLanguage && song.aiMood) return { language: song.aiLanguage, mood: song.aiMood };
    const cached = tagCache[makeKey(song)];
    if (cached) {
      song.aiLanguage = cached.language;
      song.aiMood = cached.mood;
      return cached;
    }
    // Instant fallback from 270+ pre-trained words if background scan hasn't reached this song yet
    const s = scoreText(song.name || '', `${song.name || ''} ${song.artist || ''}`);
    let mood = 'Love', best = -999;
    ['Love', 'Sad', 'Party', 'Aura'].forEach(m => { if (s[m] > best) { best = s[m]; mood = m; } });
    return { language: 'Bollywood', mood };
  }

  return {
    async tagLibrary(songsArray) {
      if (!Array.isArray(songsArray) || songsArray.length === 0) return;
      let cursor = 0;
      const worker = async () => {
        while (cursor < songsArray.length) {
          const i = cursor++;
          await classifySong(songsArray[i]);
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      console.log(` SongMind AI: ${songsArray.length} songs tagged & cached.`);
    },

    async ensureTag(song) {
      return await classifySong(song);
    },

    resetHistory(idx) {
      smartHistory.clear();
      if (typeof idx === 'number') smartHistory.add(idx);
    },

    getNextSmartIndex(currIdx, songsList) {
      if (!Array.isArray(songsList) || songsList.length <= 1) return 0;
      smartHistory.add(currIdx);

      const currSong = songsList[currIdx];
      const currMeta = getCachedOrInstant(currSong);
      const currArtists = (currSong.artist || '').toLowerCase().split(/,|&|feat\.|ft\./i).map(a => a.trim()).filter(a => a.length > 2);

      const candidates = [];
      for (let i = 0; i < songsList.length; i++) {
        if (i === currIdx || !songsList[i]) continue;
        candidates.push({ index: i, meta: getCachedOrInstant(songsList[i]) });
      }

      // 1. Same Language + Same Mood (e.g. Haryanvi Aura -> Haryanvi Aura)
      let pool = candidates.filter(c => c.meta.language === currMeta.language && c.meta.mood === currMeta.mood);
      // 2. Fallback: Same Mood across languages
      if (pool.length === 0) pool = candidates.filter(c => c.meta.mood === currMeta.mood);
      // 3. Fallback: Same Language
      if (pool.length === 0) pool = candidates.filter(c => c.meta.language === currMeta.language);
      if (pool.length === 0) pool = candidates;

      // Unplayed filter
      let unplayed = pool.filter(c => !smartHistory.has(c.index));
      if (unplayed.length === 0) {
        pool.forEach(c => smartHistory.delete(c.index));
        unplayed = pool;
      }

      // Priority to same artist
      const scored = unplayed.map(c => {
        let pts = 10;
        const candArtists = (songsList[c.index].artist || '').toLowerCase().split(/,|&|feat\.|ft\./i).map(a => a.trim());
        if (currArtists.some(a => candArtists.includes(a))) pts += 35;
        return { index: c.index, pts };
      });

      scored.sort((a, b) => b.pts - a.pts);
      const top = scored.slice(0, Math.min(5, scored.length));
      const picked = top[Math.floor(Math.random() * top.length)];

      smartHistory.add(picked.index);
      return picked.index;
    }
  };
})();

/* =================  PLAYER MODE POPUP (STRAIGHT / TRUE NO-REPEAT SHUFFLE) ================= */
let playerQueueMode = localStorage.getItem('player_queue_mode') || 'straight';
let activeLockedPlaylist = localStorage.getItem('active_locked_playlist') || null;
let playlistPlayedTracker = new Set();
let playlistShuffleHistory = [];
let isPlaylistShuffled = false;

function resetPlaylistCycle(keepCurrent = true) {
    playlistPlayedTracker.clear();
    playlistShuffleHistory = [];
    if (keepCurrent && typeof currentIndex === 'number') {
        playlistPlayedTracker.add(currentIndex);
        playlistShuffleHistory.push(currentIndex);
    }
}

document.addEventListener('click', (e) => {
    const insidePlaylist = e.target.closest('#playlist-internal-songs') || e.target.closest('.playlist-detail-header');
    if (insidePlaylist) {
        const titleEl = document.querySelector('#playlist-header-bg h1');
        if (titleEl && titleEl.innerText.trim()) {
            activeLockedPlaylist = titleEl.innerText.trim();
            localStorage.setItem('active_locked_playlist', activeLockedPlaylist);
            if (!e.target.closest('[onclick*="true"]')) {
                isPlaylistShuffled = false;
            }
            setTimeout(() => resetPlaylistCycle(true), 50);
        }
    }
}, true);

/* ===  MASTER PLAYLIST DETECTOR (Cloudflare + JioSaavn Cache) === */
function detectSongPlaylistContext(song) {
    if (!song) return null;
    /* QUEUE SOURCE LOGIC: Browse card/detail ya Home playlist se chal
       raha gaana — wahi active queue hi uski playlist hai (shuffle
       order same rahega), drawer me Playlist tab isi se khulega */
    if (Array.isArray(window._activeSaavnQueue) && window._activeSaavnQueue.length) {
        const _pos = window._activeSaavnQueue.findIndex(s => s && ((song.url && s.url === song.url) || (song.saavnId && s.saavnId === song.saavnId) || (song.name && s.name && s.name.toLowerCase() === song.name.toLowerCase())));
        if (_pos !== -1) {
            return { type: 'saavn', name: (window._amQueueSource && window._amQueueSource.name) || window._activeHomePlName || 'Playlist', tracks: window._activeSaavnQueue, currentPos: _pos };
        }
    }
    const songUrl = (song.url || '').trim();
    const songName = (song.name || '').toLowerCase().trim();
    const songKey = typeof getSongKey === 'function' ? getSongKey(song) : '';

    const isSameSong = (cand) => {
        if (!cand) return false;
        if (songUrl && cand.url && songUrl === cand.url) return true;
        if (song.driveId && cand.driveId && song.driveId === cand.driveId) return true;
        if (song.saavnId && cand.saavnId && song.saavnId === cand.saavnId) return true;
        const cName = (cand.name || '').toLowerCase().trim();
        return songName && cName && songName === cName;
    };

    // 1. Pehle Cloudflare / User Library Playlists check karo
    if (typeof userLibrary !== 'undefined' && userLibrary.playlists) {
        for (const plName of Object.keys(userLibrary.playlists)) {
            const entries = userLibrary.playlists[plName] || [];
            const indices = entries
                .map(e => resolveSongIndex(e))
                .filter(idx => idx !== -1 && playlist[idx]);

            const matchIdx = indices.find(idx => {
                const pSong = playlist[idx];
                return isSameSong(pSong) || (songKey && getSongKey(pSong) === songKey);
            });

            if (matchIdx !== undefined) {
                return {
                    type: 'local',
                    name: plName,
                    indices,
                    currentPos: indices.indexOf(matchIdx)
                };
            }
        }
    }

    // 2. Ab JioSaavn Home Playlists (RAM + localStorage cache) check karo
    const plList = Array.isArray(_homeSaavnPlaylists) ? _homeSaavnPlaylists : [];
    for (const pl of plList) {
        if (!pl || !pl.id) continue;
        let tracks = (window._hspMemCache && window._hspMemCache[pl.id]) || [];

        if (!tracks.length) {
            try {
                const saved = JSON.parse(localStorage.getItem(`am_pl_tracks_${pl.id}`) || 'null');
                if (saved && Array.isArray(saved.tracks)) tracks = saved.tracks;
            } catch (e) {}
        }

        const matchPos = tracks.findIndex(t => isSameSong(t));
        if (matchPos !== -1) {
            return {
                type: 'saavn',
                id: pl.id,
                name: pl.name,
                tracks,
                currentPos: matchPos
            };
        }
    }

    return null; // Kisi bhi playlist mein nahi mila!
}


function getActivePlaylistIndices() {
    if (typeof userLibrary === 'undefined' || !userLibrary.playlists) return [];

    if (activeLockedPlaylist && userLibrary.playlists[activeLockedPlaylist]) {
        const list = userLibrary.playlists[activeLockedPlaylist]
            .map(entry => resolveSongIndex(entry))
            .filter(idx => idx !== -1 && playlist[idx]);
        if (list.includes(currentIndex)) return list;
    }

    for (const plName of Object.keys(userLibrary.playlists)) {
        const list = userLibrary.playlists[plName]
            .map(entry => resolveSongIndex(entry))
            .filter(idx => idx !== -1 && playlist[idx]);
        if (list.includes(currentIndex)) {
            if (activeLockedPlaylist !== plName) {
                activeLockedPlaylist = plName;
                localStorage.setItem('active_locked_playlist', plName);
                resetPlaylistCycle(true);
            }
            return list;
        }
    }

    return [];
}

/* QUEUE SOURCE LOGIC — BIG LOGIC (Vijay 2026-12-31): Straight ya
   Playlist ke gaane khatam ho jayein to queue khud Smart par move
   ho jayegi aur wahi se similar gaane chalte rahenge, rukegi nahi. */
async function amMoveQueueToSmart() {
    playerQueueMode = 'smart';
    localStorage.setItem('player_queue_mode', 'smart');
    if (typeof amSetQueueSource === 'function') amSetQueueSource('smart', (window._amQueueSource && window._amQueueSource.section) || '', (window._amQueueSource && window._amQueueSource.name) || '');
    if (typeof updatePlayerModeButtonUI === 'function' && typeof findPlayerModeButton === 'function') updatePlayerModeButtonUI(findPlayerModeButton());
    ytUpNextQueue = []; /* purane gaane ki smart list nahi, abhi wale se fresh */
    saveLockedSmartQueue();
    window.__smartQueueLocked = false;
    if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
    const played = await playNextFromYouTubeBrain();
    if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
    return played;
}

window.nextSong = function() { /* MINI NEXT NO MAXIMIZE GUARD: smart/artist/saavn/playlist/straight/library sab */
    return __amAdvanceNoMaximize(async function() {
    if (playerQueueMode === 'smart' && playlist.length > 0) {
        const played = await playNextFromYouTubeBrain();
        if (played) return;
    }

    if (playerQueueMode === 'artist' && Array.isArray(window._activeArtistQueue) && window._activeArtistQueue.length > 0) {
        const curr = getCurrentlyPlayingSong();
        const curIdx = curr ? window._activeArtistQueue.findIndex(s => s && s.url === curr.url) : -1;
        const nextPos = ((curIdx !== -1 ? curIdx : (window._activeArtistQueueIdx || 0)) + 1) % window._activeArtistQueue.length;
        window._activeArtistQueueIdx = nextPos;
        playSelectedCloudSong(window._activeArtistQueue[nextPos], { noMaximize: true }); /* MINI NEXT NO MAXIMIZE */
        if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
        return;
    }

    if (playerQueueMode === 'playlist') {

        if (Array.isArray(window._activeSaavnQueue) && window._activeSaavnQueue.length > 0 && window.__tempPlayingSong) {
            const curIdx = window._activeSaavnQueue.findIndex(s => s && s.url === window.__tempPlayingSong.url);
            const _curPos = curIdx !== -1 ? curIdx : (window._activeSaavnQueueIdx || 0);
            if (_curPos >= window._activeSaavnQueue.length - 1) { await amMoveQueueToSmart(); return; } /* playlist khatam -> Smart */
            const nextPos = _curPos + 1;
            window._activeSaavnQueueIdx = nextPos;
            playSelectedCloudSong(window._activeSaavnQueue[nextPos], { noMaximize: true }); /* MINI NEXT NO MAXIMIZE */
            if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
            return;
        }

        const plIndices = getActivePlaylistIndices();
        if (plIndices.length > 0) {
            playlistPlayedTracker.add(currentIndex);
            const unplayedPool = plIndices.filter(idx => !playlistPlayedTracker.has(idx));

            if (unplayedPool.length === 0) {
                /* QUEUE SOURCE: playlist khatam -> Smart, Straight nahi */
                isPlaylistShuffled = false;
                playlistPlayedTracker.clear();
                playlistShuffleHistory = [];
                await amMoveQueueToSmart();
                return;
            } else {
                let nextIdx = -1;
                if (isPlaylistShuffled) {
                    nextIdx = unplayedPool[Math.floor(Math.random() * unplayedPool.length)];
                } else {
                    const pos = plIndices.indexOf(currentIndex);
                    for (let step = 1; step <= plIndices.length; step++) {
                        const candidate = plIndices[(pos + step) % plIndices.length];
                        if (!playlistPlayedTracker.has(candidate)) {
                            nextIdx = candidate;
                            break;
                        }
                    }
                }

                if (nextIdx !== -1) {
                    currentIndex = nextIdx;
                    playlistPlayedTracker.add(currentIndex);
                    playlistShuffleHistory.push(currentIndex);
                    loadSong(currentIndex);
                    if (audio) audio.play();
                    if (typeof updatePlayIcons === 'function') updatePlayIcons(true);
                    return;
                }
            }
        }
    }

    if (playerQueueMode === 'straight' && window._straightRowQueue && window._straightRowQueue.items.length > 0) {
        const q = window._straightRowQueue;
        if (q.pos >= q.items.length - 1) { await amMoveQueueToSmart(); return; } /* straight khatam -> Smart */
        playStraightRowItem(q.pos + 1, { noMaximize: true }); /* MINI NEXT NO MAXIMIZE */
        return;
    }

    if (playlist.length > 0) {
        /* Library Straight ka aakhri gaana bhi khatam -> Smart */
        if ((playerQueueMode === 'straight' || playerQueueMode === 'playlist') && currentIndex >= playlist.length - 1 && !window.__tempPlayingSong) {
            await amMoveQueueToSmart();
            return;
        }
        currentIndex = (currentIndex + 1) % playlist.length;
        loadSong(currentIndex);
        if (audio) audio.play();
        if (typeof updatePlayIcons === 'function') updatePlayIcons(true);
    }
    });
};

window.prevSong = function() { /* MINI NEXT NO MAXIMIZE GUARD */
    return __amAdvanceNoMaximize(async function() {
       if (playerQueueMode === 'artist' && Array.isArray(window._activeArtistQueue) && window._activeArtistQueue.length > 0) {
        const curr = getCurrentlyPlayingSong();
        const curIdx = curr ? window._activeArtistQueue.findIndex(s => s && s.url === curr.url) : -1;
        const pos = curIdx !== -1 ? curIdx : (window._activeArtistQueueIdx || 0);
        const prevPos = (pos <= 0) ? window._activeArtistQueue.length - 1 : pos - 1;
        window._activeArtistQueueIdx = prevPos;
        playSelectedCloudSong(window._activeArtistQueue[prevPos], { noMaximize: true }); /* MINI NEXT NO MAXIMIZE */
        if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
        return;
    }

 if (playerQueueMode === 'playlist' && Array.isArray(window._activeSaavnQueue) && window._activeSaavnQueue.length > 0 && window.__tempPlayingSong) {
        const curIdx = window._activeSaavnQueue.findIndex(s => s && s.url === window.__tempPlayingSong.url);
        const pos = curIdx !== -1 ? curIdx : (window._activeSaavnQueueIdx || 0);
        const prevPos = (pos <= 0) ? window._activeSaavnQueue.length - 1 : pos - 1;
        window._activeSaavnQueueIdx = prevPos;
        playSelectedCloudSong(window._activeSaavnQueue[prevPos], { noMaximize: true });
        if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
        return;
    }
 if (playerQueueMode === 'playlist') {
        const plIndices = getActivePlaylistIndices();
        if (plIndices.length > 0) {
            if (isPlaylistShuffled && playlistShuffleHistory.length > 1) {
                playlistShuffleHistory.pop();
                currentIndex = playlistShuffleHistory[playlistShuffleHistory.length - 1];
                loadSong(currentIndex);
                if (audio) audio.play();
                if (typeof updatePlayIcons === 'function') updatePlayIcons(true);
                return;
            }
            const pos = plIndices.indexOf(currentIndex);
            const prevPos = (pos <= 0) ? plIndices.length - 1 : pos - 1;
            currentIndex = plIndices[prevPos];
            playlistPlayedTracker.add(currentIndex);
            loadSong(currentIndex);
            if (audio) audio.play();
            if (typeof updatePlayIcons === 'function') updatePlayIcons(true);
            return;
        }
    }
    if (playerQueueMode === 'straight' && window._straightRowQueue && window._straightRowQueue.items.length > 0) {
        const q = window._straightRowQueue;
        playStraightRowItem((q.pos - 1 + q.items.length) % q.items.length, { noMaximize: true }); /* MINI NEXT NO MAXIMIZE */
        return;
    }
    if (playlist.length > 0) {
        currentIndex = (currentIndex - 1 + playlist.length) % playlist.length;
        loadSong(currentIndex);
        if (audio) audio.play();
        if (typeof updatePlayIcons === 'function') updatePlayIcons(true);
    }
    });
};

function findPlayerModeButton() {
    const prevEl = document.querySelector('[onclick*="prevSong"], .fa-step-backward, .fa-backward-step');
    if (prevEl) {
        const prevBtn = prevEl.closest('button, div[onclick]') || prevEl;
        const leftBtn = prevBtn ? prevBtn.previousElementSibling : null;
        if (leftBtn && !leftBtn.closest('#library-screen') && leftBtn.id !== 'am-bottom-queue-btn') {
            return leftBtn;
        }
    }
    const byId = document.getElementById('shuffle-btn') || document.getElementById('mode-btn');
    if (byId && !byId.closest('#library-screen')) return byId;
    return null;
}

function updatePlayerModeButtonUI(btn) {
    if (!btn) return;
    const icon = btn.tagName === 'I' ? btn : btn.querySelector('i');
    if (playerQueueMode === 'smart') {
        btn.style.color = '#ff3b30';
        if (icon) {
            icon.className = 'fas fa-infinity';
            icon.style.color = '#ff3b30';
        }
    } else if (playerQueueMode === 'playlist') {
        btn.style.color = '#ff3b30';
        if (icon) {
            icon.className = 'fas fa-list-ul';
            icon.style.color = '#ff3b30';
        }
    } else {
        btn.style.color = '#ffffff';
        if (icon) {
            icon.className = 'fas fa-long-arrow-alt-right';
            icon.style.color = '#ffffff';
        }
    }

    const infBadge = document.getElementById('am-queue-infinity-badge');
    if (infBadge) {
        infBadge.style.display = playerQueueMode === 'smart' ? 'inline-block' : 'none';
    }
}

function setPlayerQueueMode(mode) {
    playerQueueMode = mode;
    localStorage.setItem('player_queue_mode', mode);
    closePlayerModePopup();

    const btn = findPlayerModeButton();
    updatePlayerModeButtonUI(btn);

    if (mode === 'smart') {
        const activeSong = getCurrentlyPlayingSong();
        if (activeSong) {
            ytUpNextQueue = [];
            saveLockedSmartQueue();
            fetchYouTubeBrainSuggestions(activeSong, false);
        }
        if (typeof showTempMessage === 'function') showTempMessage(` Smart Shuffle: AutoPlaying similar music`);

    } else if (mode === 'playlist') {
        const activeSong = getCurrentlyPlayingSong();
        const ctx = detectSongPlaylistContext(activeSong);

        if (!ctx) {
            // Kisi playlist mein nahi hai — Straight mode par hi rakho
            playerQueueMode = 'straight';
            localStorage.setItem('player_queue_mode', 'straight');
            updatePlayerModeButtonUI(findPlayerModeButton());
            if (typeof showTempMessage === 'function') showTempMessage(` Not in any playlist`);
            if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
            return;
        }

        if (ctx.type === 'saavn') {
            window._activeSaavnQueue = [...ctx.tracks];
            window._activeSaavnQueueIdx = ctx.currentPos;
            window._activeHomePlName = ctx.name;
            if (typeof showTempMessage === 'function') showTempMessage(` Playlist: ${ctx.name} (${ctx.tracks.length} songs)`);
        } else {
            window._activeSaavnQueue = null;
            activeLockedPlaylist = ctx.name;
            localStorage.setItem('active_locked_playlist', ctx.name);
            resetPlaylistCycle(true);
            if (typeof showTempMessage === 'function') showTempMessage(` Playlist: ${ctx.name} (${ctx.indices.length} songs)`);
        }

    } else if (mode === 'artist') {
        if (!Array.isArray(window._activeArtistQueue) || window._activeArtistQueue.length === 0) {
            playerQueueMode = 'straight';
            localStorage.setItem('player_queue_mode', 'straight');
            updatePlayerModeButtonUI(findPlayerModeButton());
            if (typeof showTempMessage === 'function') showTempMessage(` No active artist queue`);
            if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
            return;
        }
        if (typeof showTempMessage === 'function') showTempMessage(` Artist: ${window._activeArtistName || 'Artist'} (${window._activeArtistQueue.length} songs)`);

    } else {
        playlistPlayedTracker.clear();
        if (typeof showTempMessage === 'function') showTempMessage(` Straight Mode`);
    }

    /* QUEUE SOURCE: haath se tab badla to source mode bhi wahi */
    if (typeof amSetQueueSource === 'function' && playerQueueMode === mode) {
        amSetQueueSource(mode, (window._amQueueSource && window._amQueueSource.section) || '', (window._amQueueSource && window._amQueueSource.name) || window._activeHomePlName || '');
    }
    if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();
}

function closePlayerModePopup() {
    const popup = document.getElementById('player-mode-liquid-popup');
    if (popup) {
        popup.style.opacity = '0';
        popup.style.transform = 'scale(0.75) translateY(8px)';
        setTimeout(() => popup.remove(), 200);
    }
}

function openPlayerModePopup(btn) {
    const existing = document.getElementById('player-mode-liquid-popup');
    if (existing) {
        closePlayerModePopup();
        return;
    }

    const rect = btn.getBoundingClientRect();
    const popup = document.createElement('div');
    popup.id = 'player-mode-liquid-popup';
    popup.onclick = (e) => e.stopPropagation();

    const bottomPos = rect.top > 120 ? (window.innerHeight - rect.top + 14) : 160;
    const leftPos = rect.left > 0 ? Math.max(16, rect.left - 4) : 24;

    popup.style.cssText = `
        position: fixed;
        bottom: ${bottomPos}px;
        left: ${leftPos}px;
        width: 195px;
        background: linear-gradient(145deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.05) 100%);
        backdrop-filter: blur(22px) saturate(185%);
        -webkit-backdrop-filter: blur(22px) saturate(185%);
        border: 1px solid rgba(255,255,255,0.28);
        border-radius: 22px;
        box-shadow: 0 20px 45px rgba(0,0,0,0.65), inset 0 1px 1px rgba(255,255,255,0.35);
        z-index: 2147483647;
        overflow: hidden;
        transform-origin: bottom left;
        opacity: 0;
        transform: scale(0.75) translateY(8px);
        transition: transform 0.34s cubic-bezier(0.22, 1.25, 0.36, 1), opacity 0.22s ease;
    `;

    const isStraight = playerQueueMode === 'straight';
    const isPlaylist = playerQueueMode === 'playlist';
    const isSmart = playerQueueMode === 'smart';

    popup.innerHTML = `
        <div id="mode-opt-straight" style="padding: 14px 18px; display: flex; align-items: center; justify-content: space-between; color: white; font-size: 14.5px; font-weight: ${isStraight ? '700' : '500'}; cursor: pointer; border-bottom: 0.5px solid rgba(255,255,255,0.16);">
            <div style="display: flex; align-items: center; gap: 10px;">
                <i class="fas fa-long-arrow-alt-right" style="width: 16px; color: rgba(255,255,255,0.9);"></i>
                <span>Straight</span>
            </div>
            ${isStraight ? '<i class="fas fa-check" style="color: #ff3b30; font-size: 14px;"></i>' : ''}
        </div>
        <div id="mode-opt-playlist" style="padding: 14px 18px; display: flex; align-items: center; justify-content: space-between; color: white; font-size: 14.5px; font-weight: ${isPlaylist ? '700' : '500'}; cursor: pointer;">
            <div style="display: flex; align-items: center; gap: 10px;">
                <i class="fas fa-list-ul" style="width: 16px; color: rgba(255,255,255,0.9);"></i>
                <span>Playlist</span>
            </div>
            ${isPlaylist ? '<i class="fas fa-check" style="color: #ff3b30; font-size: 14px;"></i>' : ''}
        </div>
        <div id="mode-opt-smart" style="padding: 14px 18px; display: flex; align-items: center; justify-content: space-between; color: white; font-size: 14.5px; font-weight: ${isSmart ? '700' : '500'}; cursor: pointer; border-top: 0.5px solid rgba(255,255,255,0.16);">
            <div style="display: flex; align-items: center; gap: 10px;">
                <i class="fas fa-infinity" style="width: 16px; color: #ff3b30;"></i>
                <span>Smart Shuffle</span>
            </div>
            ${isSmart ? '<i class="fas fa-check" style="color: #ff3b30; font-size: 14px;"></i>' : ''}
        </div>
    `;

    document.body.appendChild(popup);

    requestAnimationFrame(() => {
        popup.style.opacity = '1';
        popup.style.transform = 'scale(1) translateY(0)';
    });

    document.getElementById('mode-opt-straight').onclick = () => setPlayerQueueMode('straight');
    document.getElementById('mode-opt-playlist').onclick = () => setPlayerQueueMode('playlist');
    document.getElementById('mode-opt-smart').onclick = () => setPlayerQueueMode('smart');
}

/* ============================================================================
    APPLE MUSIC BOTTOM-RIGHT QUEUE ICON & "CONTINUE PLAYING" SHEET
   ============================================================================ */
function ensureAppleBottomQueueButton() {
    const pScreen = document.getElementById('player-screen');
    if (!pScreen || document.getElementById('am-bottom-queue-btn')) return;

    const btn = document.createElement('div');
    btn.id = 'am-bottom-queue-btn';
    btn.onclick = (e) => {
        e.stopPropagation();
        toggleAppleQueueDrawer();
    };
    btn.style.cssText = `
        position: absolute;
        bottom: calc(env(safe-area-inset-bottom, 16px) + 18px);
        right: 26px;
        width: 40px;
        height: 40px;
        border-radius: 12px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: rgba(255,255,255,0.85);
        cursor: pointer;
        z-index: 2147483647;
    `;
    btn.innerHTML = `
        <div style="position: relative; display: flex; align-items: center; justify-content: center;">
            <i class="fas fa-list-ul" style="font-size: 19px;"></i>
            <span id="am-queue-infinity-badge" style="display: ${playerQueueMode === 'smart' ? 'inline-block' : 'none'}; position: absolute; top: -8px; right: -10px; font-size: 11px; font-weight: 800; color: #ffffff;">∞</span>
        </div>
    `;
    pScreen.appendChild(btn);
}

function toggleAppleQueueDrawer() {
    let drawer = document.getElementById('am-queue-drawer');
    if (drawer && drawer.dataset.open === 'true') {
        closeAppleQueueDrawer();
        return;
    }
    openAppleQueueDrawer();
}

function openAppleQueueDrawer() {
    let drawer = document.getElementById('am-queue-drawer');
    if (!drawer) {
        drawer = document.createElement('div');
        drawer.id = 'am-queue-drawer';
        drawer.onclick = (e) => e.stopPropagation();
        const pScreen = document.getElementById('player-screen') || document.body;
        pScreen.appendChild(drawer);
    }

    const activeSongForQueue = getCurrentlyPlayingSong();
    if (playerQueueMode === 'smart' && ytUpNextQueue.length === 0 && !ytUpNextLoading && activeSongForQueue) {
        window.__smartQueueLocked = false;
        fetchYouTubeBrainSuggestions(activeSongForQueue, false);
    }



    drawer.dataset.open = 'true';
    drawer.classList.toggle('am-landscape-half', typeof isLandscapePlayer === 'function' && isLandscapePlayer());
    drawer.style.cssText = `
        position: fixed;
        inset: 0;
        background: rgba(18, 18, 22, 0.88);
        backdrop-filter: blur(38px) saturate(190%);
        -webkit-backdrop-filter: blur(38px) saturate(190%);
        z-index: 2147483646;
        display: flex;
        flex-direction: column;
        padding: calc(env(safe-area-inset-top, 16px) + 14px) 22px calc(env(safe-area-inset-bottom, 16px) + 22px) 22px;
        color: white;
        opacity: 0;
        transform: translateY(24px);
        transition: opacity 0.28s ease, transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);
    `;

    renderAppleQueueDrawer();

    requestAnimationFrame(() => {
        drawer.style.opacity = '1';
        drawer.style.transform = 'translateY(0)';
    });
}

function closeAppleQueueDrawer() {
    const drawer = document.getElementById('am-queue-drawer');
    if (!drawer) return;
    drawer.dataset.open = 'false';
    drawer.style.opacity = '0';
    drawer.style.transform = 'translateY(24px)';
    setTimeout(() => drawer.remove(), 260);
}

async function playQueueDrawerItem(type, index) {
    if (type === 'yt') {
        const item = ytUpNextQueue[index];
        if (!item) return;
        ytUpNextQueue.splice(index, 1);
        saveLockedSmartQueue();

        if (typeof showTempMessage === 'function') showTempMessage(` Playing: ${item.title}`);
        const picked = item.resolvedTrack
            || (await searchJioSaavnTracks(item.query, 3))[0]
            || (await searchAudiusTracks(item.query, 2))[0];
        if (picked) {
            const existingIdx = playlist.findIndex(p => p && p.url === picked.url);
            window.__playingFromSmartQueue = true;

            if (existingIdx !== -1) {
                window.__tempPlayingSong = null;
                currentIndex = existingIdx;
                loadSong(currentIndex);
            } else {
                // Library mein add mat karo — temporarily bajao!
                window.__tempPlayingSong = picked;
                playTemporaryOutsideSong(picked);
            }
            renderAppleQueueDrawer();
        }
    } else if (type === 'lib') {
        window.__tempPlayingSong = null;
        currentIndex = index;
        window.__playingFromSmartQueue = true;
        loadSong(currentIndex);
        renderAppleQueueDrawer();
    }
}


function renderAppleQueueDrawer() {
    const drawer = document.getElementById('am-queue-drawer');
    if (!drawer || drawer.dataset.open !== 'true') return;

    const curr = window.__tempPlayingSong || playlist[currentIndex] || { name: 'Not Playing', artist: '', img: defaultImg };

    const plContext = detectSongPlaylistContext(curr);
    const hasPlaylist = !!plContext;

    const isInArtistQueue = Array.isArray(window._activeArtistQueue) && window._activeArtistQueue.some(s =>
        s && ((curr.url && s.url === curr.url) || (curr.name && s.name && s.name.toLowerCase() === curr.name.toLowerCase()))
    );
    const hasArtistQueue = isInArtistQueue;
    const isSmart = playerQueueMode === 'smart';
    const isPlaylist = playerQueueMode === 'playlist' && hasPlaylist;
    const isArtist = playerQueueMode === 'artist' && hasArtistQueue;

    // Agar current gaana purane artist ka nahi hai, toh auto Straight mode par shift kar do
    if (playerQueueMode === 'artist' && !hasArtistQueue) {
        playerQueueMode = 'straight';
        localStorage.setItem('player_queue_mode', 'straight');
        if (typeof updatePlayerModeButtonUI === 'function' && typeof findPlayerModeButton === 'function') {
            updatePlayerModeButtonUI(findPlayerModeButton());
        }
    }




    let upcomingHTML = '';
    if (isSmart) {
        if (ytUpNextQueue.length === 0) {
            upcomingHTML = `<div style="padding: 40px 10px; text-align: center; color: rgba(255,255,255,0.5); font-size: 14px;"> Smart Shuffle is finding similar songs...</div>`;
        } else {
    
            upcomingHTML = ytUpNextQueue.map((item, idx) => `
                <div class="am-q-row" data-q-type="yt" data-q-idx="${idx}" onclick="playQueueDrawerItem('yt', ${idx})" style="display: flex; align-items: center; justify-content: space-between; padding: 9px 0; border-bottom: 0.5px solid rgba(255,255,255,0.08); cursor: pointer; touch-action: pan-y;">
                    <div style="display: flex; align-items: center; gap: 13px; min-width: 0; flex: 1;">
                        <img src="${item.img || defaultImg}" style="width: 48px; height: 48px; border-radius: 8px; object-fit: cover; flex-shrink: 0; background: #222;">
                        <div style="min-width: 0; flex: 1;">
                            <div style="font-size: 15px; font-weight: 600; color: #ffffff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${item.title}</div>
                            <div style="font-size: 13px; color: rgba(255,255,255,0.6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px;">${item.artist || 'Smart Shuffle • JioSaavn'}</div>
                        </div>
                    </div>
                    <i class="fas fa-bars am-q-handle" onclick="event.stopPropagation()" style="color: rgba(255,255,255,0.45); font-size: 16px; padding: 12px 6px 12px 14px; touch-action: none; cursor: grab;"></i>
                </div>
            `).join('');
        }

    } else if (isArtist) {
        const curIdx = window._activeArtistQueue.findIndex(s => s && s.url === curr.url);
        const startPos = curIdx !== -1 ? curIdx : (window._activeArtistQueueIdx || 0);
        const upcoming = [];
        for (let step = 1; step < window._activeArtistQueue.length; step++) {
            const idx = (startPos + step) % window._activeArtistQueue.length;
            upcoming.push({ song: window._activeArtistQueue[idx], idx });
        }

        upcomingHTML = upcoming.map(({ song, idx }) => `
            <div onclick="window._activeArtistQueueIdx=${idx}; playSelectedCloudSong(window._activeArtistQueue[${idx}], { noMaximize: true }); renderAppleQueueDrawer();" style="display: flex; align-items: center; justify-content: space-between; padding: 9px 0; border-bottom: 0.5px solid rgba(255,255,255,0.08); cursor: pointer;">
                <div style="display: flex; align-items: center; gap: 13px; min-width: 0; flex: 1;">
                    <img src="${song.img || defaultImg}" style="width: 48px; height: 48px; border-radius: 8px; object-fit: cover; flex-shrink: 0; background: #222;">
                    <div style="min-width: 0; flex: 1;">
                        <div style="font-size: 15px; font-weight: 600; color: #ffffff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${song.name}</div>
                        <div style="font-size: 13px; color: rgba(255,255,255,0.6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px;">${song.artist}</div>
                    </div>
                </div>
                <i class="fas fa-bars" style="color: rgba(255,255,255,0.3); font-size: 14px; padding-left: 12px;"></i>
            </div>
        `).join('');

    } else if (isPlaylist && plContext && plContext.type === 'saavn') {
        // QUEUE SOURCE: active queue ka order (shuffle) overwrite mat karo
        if (window._activeSaavnQueue !== plContext.tracks) window._activeSaavnQueue = [...plContext.tracks];
        window._activeHomePlName = plContext.name;
        const startPos = plContext.currentPos !== -1 ? plContext.currentPos : 0;
        const upcoming = [];
        for (let idx = startPos + 1; idx < plContext.tracks.length; idx++) {
            upcoming.push({ song: plContext.tracks[idx], idx });
        }
        if (!upcoming.length) upcomingHTML = `<div style="padding: 28px 10px; text-align: center; color: rgba(255,255,255,0.5); font-size: 14px;">Playlist khatam — Smart se similar gaane chalenge ∞</div>`;

        if (upcoming.length) upcomingHTML = upcoming.map(({ song, idx }) => `
            <div onclick="window._activeSaavnQueueIdx=${idx}; playSelectedCloudSong(window._activeSaavnQueue[${idx}], { noMaximize: true }); renderAppleQueueDrawer();" style="display: flex; align-items: center; justify-content: space-between; padding: 9px 0; border-bottom: 0.5px solid rgba(255,255,255,0.08); cursor: pointer;">
                <div style="display: flex; align-items: center; gap: 13px; min-width: 0; flex: 1;">
                    <img src="${song.img || defaultImg}" style="width: 48px; height: 48px; border-radius: 8px; object-fit: cover; flex-shrink: 0; background: #222;">
                    <div style="min-width: 0; flex: 1;">
                        <div style="font-size: 15px; font-weight: 600; color: #ffffff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${song.name}</div>
                        <div style="font-size: 13px; color: rgba(255,255,255,0.6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px;">${song.artist}</div>
                    </div>
                </div>
                <i class="fas fa-bars" style="color: rgba(255,255,255,0.3); font-size: 14px; padding-left: 12px;"></i>
            </div>
        `).join('');


    } else {
        let nextIndices = [];
        if (isPlaylist) {

            const plIndices = getActivePlaylistIndices();
            const pos = plIndices.indexOf(currentIndex);
            if (pos !== -1) {
                for (let p = pos + 1; p < plIndices.length; p++) nextIndices.push(plIndices[p]);
            }
        } else if (window._straightRowQueue && window._straightRowQueue.items.length > 0) {
            const q = window._straightRowQueue;
            const rowUpcoming = [];
            for (let p = q.pos + 1; p < q.items.length; p++) rowUpcoming.push(p);
            if (!rowUpcoming.length) upcomingHTML = `<div style="padding: 28px 10px; text-align: center; color: rgba(255,255,255,0.5); font-size: 14px;">Queue khatam — Smart se similar gaane chalenge ∞</div>`;
            if (rowUpcoming.length) upcomingHTML = rowUpcoming.slice(0, 12).map(pos => {
                const s = q.items[pos].song;
                if (!s) return '';
                return `
                <div onclick="playStraightRowItem(${pos}, { noMaximize: true })" style="display: flex; align-items: center; justify-content: space-between; padding: 9px 0; border-bottom: 0.5px solid rgba(255,255,255,0.08); cursor: pointer;">
                    <div style="display: flex; align-items: center; gap: 13px; min-width: 0; flex: 1;">
                        <img src="${s.img || defaultImg}" style="width: 48px; height: 48px; border-radius: 8px; object-fit: cover; flex-shrink: 0; background: #222;">
                        <div style="min-width: 0; flex: 1;">
                            <div style="font-size: 15px; font-weight: 600; color: #ffffff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${s.name}</div>
                            <div style="font-size: 13px; color: rgba(255,255,255,0.6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px;">${s.artist}</div>
                        </div>
                    </div>
                    <i class="fas fa-bars" style="color: rgba(255,255,255,0.3); font-size: 14px; padding-left: 12px;"></i>
                </div>`;
            }).join('');
        } else {
            for (let step = 1; step <= Math.min(12, playlist.length - 1); step++) {
                nextIndices.push((currentIndex + step) % playlist.length);
            }
        }

        if (!upcomingHTML) upcomingHTML = nextIndices.slice(0, 12).map(idx => {
            const s = playlist[idx];
            if (!s) return '';
            return `
                <div onclick="playQueueDrawerItem('lib', ${idx})" style="display: flex; align-items: center; justify-content: space-between; padding: 9px 0; border-bottom: 0.5px solid rgba(255,255,255,0.08); cursor: pointer;">
                    <div style="display: flex; align-items: center; gap: 13px; min-width: 0; flex: 1;">
                        <img src="${s.img || defaultImg}" style="width: 48px; height: 48px; border-radius: 8px; object-fit: cover; flex-shrink: 0; background: #222;">
                        <div style="min-width: 0; flex: 1;">
                            <div style="font-size: 15px; font-weight: 600; color: #ffffff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${s.name}</div>
                            <div style="font-size: 13px; color: rgba(255,255,255,0.6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px;">${s.artist}</div>
                        </div>
                    </div>
                    <i class="fas fa-bars" style="color: rgba(255,255,255,0.3); font-size: 14px; padding-left: 12px;"></i>
                </div>
            `;
        }).join('');
    }

    const subtitle = isSmart
        ? 'AutoPlaying similar music'
        : isArtist
            ? `Playing from ${window._activeArtistName || 'Artist'}`
            : (isPlaylist && plContext
                ? `Playing from ${plContext.name}`
                : (window._straightRowQueue ? `Playing from ${window._straightRowQueue.title}` : 'Playing from Library'));



    drawer.innerHTML = `
        <!-- Top Grabber Bar -->
        <div style="width: 40px; height: 5px; border-radius: 99px; background: rgba(255,255,255,0.35); margin: 0 auto 18px auto;"></div>

        <!-- Mini Now Playing Header (Apple Music Style) -->
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px;">
            <div style="display: flex; align-items: center; gap: 13px; min-width: 0; flex: 1;">
                <img src="${curr.img || defaultImg}" style="width: 56px; height: 56px; border-radius: 10px; object-fit: cover; box-shadow: 0 8px 20px rgba(0,0,0,0.45); flex-shrink: 0;">
                <div style="min-width: 0; flex: 1;">
                    <div style="font-size: 16px; font-weight: 700; color: #ffffff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${curr.name}</div>
                    <div style="font-size: 14px; color: rgba(255,255,255,0.68); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px;">${curr.artist}</div>
                </div>
            </div>
        </div>

        <!-- Apple Music Mode Pills Row (Straight / Playlist / Smart / Artist) -->
        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 20px;">
            <button onclick="setPlayerQueueMode('straight')" style="height: 36px; border-radius: 18px; border: none; background: ${playerQueueMode === 'straight' ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.12)'}; color: ${playerQueueMode === 'straight' ? '#111' : '#fff'}; font-size: 12px; font-weight: 700; cursor: pointer;">
                Straight
            </button>
            <button ${hasPlaylist ? `onclick="setPlayerQueueMode('playlist')"` : 'disabled'} style="height: 36px; border-radius: 18px; border: none; background: ${isPlaylist ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.12)'}; color: ${isPlaylist ? '#111' : '#fff'}; font-size: 12px; font-weight: 700; cursor: ${hasPlaylist ? 'pointer' : 'not-allowed'}; opacity: ${hasPlaylist ? '1' : '0.32'}; pointer-events: ${hasPlaylist ? 'auto' : 'none'};">
                Playlist
            </button>
            <button onclick="setPlayerQueueMode('smart')" style="height: 36px; border-radius: 18px; border: none; background: ${isSmart ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.12)'}; color: ${isSmart ? '#111' : '#fff'}; font-size: 12px; font-weight: 800; display: flex; align-items: center; justify-content: center; gap: 3px; cursor: pointer;">
                <span>∞</span><span>Smart</span>
            </button>
            <button ${hasArtistQueue ? `onclick="setPlayerQueueMode('artist')"` : 'disabled'} style="height: 36px; border-radius: 18px; border: none; background: ${isArtist ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.12)'}; color: ${isArtist ? '#111' : '#fff'}; font-size: 12px; font-weight: 700; cursor: ${hasArtistQueue ? 'pointer' : 'not-allowed'}; opacity: ${hasArtistQueue ? '1' : '0.32'}; pointer-events: ${hasArtistQueue ? 'auto' : 'none'};">
                Artist
            </button>
        </div>


        <!-- Continue Playing Heading -->
        <div style="margin-bottom: 8px;">
            <div style="font-size: 17px; font-weight: 700; color: #ffffff;">Continue Playing</div>
            <div style="font-size: 13px; color: rgba(255,255,255,0.6); margin-top: 2px;">${subtitle}</div>
        </div>

        <!-- Scrollable Up Next Track List -->
        <div style="flex: 1; overflow-y: auto; padding-bottom: 20px;">
            ${upcomingHTML}
        </div>
    `;

    initQueueDragReorder(drawer);

}

function initQueueDragReorder(drawer) {
    const handles = drawer.querySelectorAll('.am-q-handle');
    handles.forEach((handle) => {
        handle.addEventListener('touchstart', (e) => {
            const row = handle.closest('.am-q-row');
            if (!row || row.dataset.qType !== 'yt') return;
            e.stopPropagation();

            const listParent = row.parentElement;
            const rows = Array.from(listParent.querySelectorAll('.am-q-row'));
            const fromIdx = parseInt(row.dataset.qIdx, 10);
            const rowHeight = row.getBoundingClientRect().height || 66;
            const startY = e.touches[0].clientY;
            let currentTargetIdx = fromIdx;

            // Baaki rows par smooth transition lagao
            rows.forEach((r) => {
                if (r !== row) {
                    r.style.transition = 'transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1)';
                }
            });

            row.style.transition = 'none';
            row.style.opacity = '0.92';
            row.style.background = 'rgba(255,255,255,0.12)';
            row.style.borderRadius = '12px';
            row.style.position = 'relative';
            row.style.zIndex = '20';
            row.style.boxShadow = '0 10px 26px rgba(0,0,0,0.5)';

            const onMove = (ev) => {
                ev.preventDefault();
                const dy = ev.touches[0].clientY - startY;
                row.style.transform = `translate3d(0, ${dy}px, 0) scale(1.02)`;

                // Calculate exact target slot
                const shifted = Math.round(dy / rowHeight);
                currentTargetIdx = Math.max(0, Math.min(rows.length - 1, fromIdx + shifted));

                // Baaki gaano ko live upar/neeche slide karke jagah banao
                rows.forEach((r, i) => {
                    if (r === row) return;
                    let shiftY = 0;
                    if (fromIdx < currentTargetIdx && i > fromIdx && i <= currentTargetIdx) {
                        shiftY = -rowHeight; // Neeche drag kar rahe ho -> beech wale upar slide honge
                    } else if (fromIdx > currentTargetIdx && i >= currentTargetIdx && i < fromIdx) {
                        shiftY = rowHeight; // Upar drag kar rahe ho -> beech wale neeche slide honge
                    }
                    r.style.transform = shiftY ? `translate3d(0, ${shiftY}px, 0)` : 'translate3d(0, 0, 0)';
                });
            };

            const onEnd = () => {
                document.removeEventListener('touchmove', onMove);
                document.removeEventListener('touchend', onEnd);

                rows.forEach((r) => {
                    r.style.transition = '';
                    r.style.transform = '';
                });
                row.style.opacity = '';
                row.style.background = '';
                row.style.borderRadius = '';
                row.style.zIndex = '';
                row.style.boxShadow = '';

                if (currentTargetIdx !== fromIdx && ytUpNextQueue[fromIdx]) {
                    const [moved] = ytUpNextQueue.splice(fromIdx, 1);
                    ytUpNextQueue.splice(currentTargetIdx, 0, moved);
                    saveLockedSmartQueue();
                    renderAppleQueueDrawer();
                }
            };

            document.addEventListener('touchmove', onMove, { passive: false });
            document.addEventListener('touchend', onEnd);
        }, { passive: true });
    });
}

function applyPlayerMarquee() {
    ['player-title', 'player-artist'].forEach((id) => {
        const el = document.getElementById(id);
        if (!el || !el.parentElement) return;

        el.classList.remove('am-marquee-active');
        el.style.removeProperty('--scroll-dist');
        el.style.removeProperty('--scroll-dur');

        // Reflow force taaki exact width mile
        void el.offsetWidth;

        const containerW = el.parentElement.clientWidth;
        const textW = el.scrollWidth;
        const overflow = textW - containerW;

        if (containerW > 0 && overflow > 2) {
            const dur = Math.max(4, Math.min(12, overflow / 25));
            el.style.setProperty('--scroll-dist', `${overflow + 12}px`);
            el.style.setProperty('--scroll-dur', `${dur.toFixed(1)}s`);
            el.classList.add('am-marquee-active');
        }
    });
}
window.addEventListener('resize', applyPlayerMarquee);



document.addEventListener('click', (e) => {
    const modeBtn = findPlayerModeButton();
    if (modeBtn && (e.target === modeBtn || modeBtn.contains(e.target))) {
        e.stopImmediatePropagation();
        e.preventDefault();
        openPlayerModePopup(modeBtn);
        return;
    }

    const popup = document.getElementById('player-mode-liquid-popup');
    if (popup && !popup.contains(e.target)) {
        closePlayerModePopup();
    }
}, true);

setInterval(() => {
    ensureAppleBottomQueueButton();
    const btn = findPlayerModeButton();
    if (btn && !btn.closest('#library-screen') && !btn.dataset.modeStyled) {
        btn.dataset.modeStyled = 'true';
        btn.removeAttribute('onclick');
        updatePlayerModeButtonUI(btn);
    }
}, 500);
/* ============================================================================
    APPLE MUSIC 120FPS LIQUID GLASS DOCK (EXACT PILL & SHELL ALIGNMENT FIX)
   ============================================================================ */
(function initAppleMusicLiquidDock() {
    const oldWrap = document.getElementById('am-liquid-glass-dock-wrap');
    if (oldWrap) oldWrap.remove();
    const oldStyle = document.getElementById('am-liquid-dock-styles');
    if (oldStyle) oldStyle.remove();

    // 1. Inject GPU-Only CSS (Exact 1:1 Shell & Pill Alignment)
    // BOTTOM BARS SHAPE (demo geometry only: dock 404x58, search 58 circle, gap 10, mini 54 pill above; glass logic/settings unchanged)
    const style = document.createElement('style');
    style.id = 'am-liquid-dock-styles';
    style.textContent = `
        #tab-stack, #search-stack, #bottom-navigation-container,
        .bottom-nav-container, .bottom-nav, .bottom-bar, .nav-container, .tab-bar,
        nav:not(#am-liquid-glass-dock-wrap):not(.am-lib-rows) {
            display: none !important;
            height: 0 !important;
            min-height: 0 !important;
            padding: 0 !important;
            margin: 0 !important;
            background: transparent !important;
            border: none !important;
            box-shadow: none !important;
            pointer-events: none !important;
        }

        html, body {
            background: #000000 !important;
            width: 100% !important;
            height: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: hidden !important;
        }

        #home-screen, #playlist-screen, #library-screen {
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            right: 0 !important;
            bottom: 0 !important;
            width: 100vw !important;
            height: 100dvh !important;
            max-height: 100dvh !important;
            margin: 0 !important;
            padding-bottom: 150px !important;
            overflow-y: auto !important;
            -webkit-overflow-scrolling: touch !important;
            box-sizing: border-box !important;
        }

        #am-liquid-glass-dock-wrap {
            position: fixed;
            bottom: max(12px, env(safe-area-inset-bottom));
            left: 50%;
            /* DOCK RESTORE GLITCH FIX: wrap khud bhi viewport ke andar
               bandha rahe (389px par 367px), warna purani chaudi
               geometry par search gola right se clip hota tha. */
            width: min(404px, calc(100vw - 22px));
            max-width: calc(100vw - 22px);
            box-sizing: border-box;
            transform: translate3d(-50%, 0, 0);
            z-index: 19500;
            display: flex;
            align-items: center;
            justify-content: center;
            /* COLLAPSED MINI TAP FIX: wrap poori row (404px) ka hai aur
               mini (z19480) se upar (z19500) hai. pointer-events:auto
               rehne par collapsed state me beech wale mini ke play/next/
               maximize taps bhi yahi kha jata tha (gole sirf kinaro par
               hain, beech khali hai). Ab wrap/dock taps pass karte hain,
               sirf asal shells (tab pill/search gola) tap lete hain. */
            pointer-events: none;
            will-change: transform;
        }

        .am-glass-dock {
            position: relative;
            width: 100%;
            max-width: calc(100vw - 22px);
            box-sizing: border-box;
            height: 58px;
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif;
            user-select: none;
            -webkit-user-select: none;
            touch-action: pan-y;
            pointer-events: none; /* COLLAPSED MINI TAP FIX: beech ka hissa mini ko */
            /* BAR STRETCH BOTH SIDES: pura dock (tab pill + search gola,
               WebGL canvas samet) center se dono side stretch hota hai */
            transform-origin: center center;
            will-change: transform;
        }

        .am-dock-webgl {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            z-index: 0;
            pointer-events: none;
            display: block;
            opacity: 1 !important;
            visibility: visible !important;
            border-radius: 9999px;
        }
        /* GLASS DISTORTION RESTORE: shell bilkul transparent rahe taaki
           neeche WebGL canvas ki refraction/distortion dikhe; koi tint
           use dhake nahi. Shader settings unchanged. */
        .am-glass-dock.am-glass-fallback .am-glass-shell {
            background: rgba(34, 34, 38, 0.55) !important;
            backdrop-filter: blur(28px) saturate(180%);
            -webkit-backdrop-filter: blur(28px) saturate(180%);
        }

        .am-glass-shell {
            position: absolute;
            top: 0;
            height: 58px;
            box-sizing: border-box;
            border-radius: 9999px;
            overflow: hidden;
            border: 0.5px solid rgba(255, 255, 255, 0.38);
            box-shadow:
                0 14px 34px rgba(0, 0, 0, 0.62),
                0 2px 8px rgba(0, 0, 0, 0.38),
                inset 0 0.5px 0.5px rgba(255, 255, 255, 0.85),
                inset 0 -0.5px 0.5px rgba(255, 255, 255, 0.25);
            background: transparent;
            z-index: 1;
            transform: translate3d(0, 0, 0);
            will-change: transform, width;
            pointer-events: auto; /* COLLAPSED MINI TAP FIX: sirf shell (pill/gola) hi hit area */
        }

        .am-tabs-shell {
            left: 0;
            padding: 0;
        }

        .am-search-shell {
            right: 0;
            padding: 0;
        }

        /* BAR SHINE ON SWITCH (Vijay: bar stretch ke saath halka shine
           bhi kare). Sirf ek subtle highlight band hai jo switch ke
           time bubble ke saath-saath tab pill + search gole par sweep
           karta hai, settle par fade out. Shell ke overflow:hidden se
           pill/gole ki shape me hi clipped rehta hai. Glass shader/
           logic/settings bilkul untouched, taps bhi nahi rokta. */
        .am-bar-shine {
            position: absolute;
            top: -25%;
            bottom: -25%;
            left: 0;
            width: 38%;
            z-index: 4;
            pointer-events: none;
            opacity: 0;
            background:
                linear-gradient(180deg, rgba(255, 255, 255, 0.35), rgba(255, 255, 255, 0) 45%),
                linear-gradient(100deg, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 0.55) 50%, rgba(255, 255, 255, 0) 100%);
            transform: translate3d(-150%, 0, 0) skewX(-12deg);
            will-change: transform, opacity;
        }

        .am-tab-indicator {
            position: absolute;
            top: 4px;
            left: 0;
            height: 50px;
            box-sizing: border-box;
            border-radius: 9999px;
            background: rgba(255, 255, 255, 0.08);
            border: 0.5px solid rgba(255, 255, 255, 0.64);
            box-shadow:
                0 3px 12px rgba(0, 0, 0, 0.28),
                inset 0 0.5px 0.5px rgba(255, 255, 255, 0.95),
                inset 0 -0.5px 0.5px rgba(255, 255, 255, 0.25);
            pointer-events: none;
            z-index: 1;
            will-change: transform, width, opacity;
        }

        /* Exact 4px inset on left & right so all 3 tabs sit dead-center inside pill */
        .am-tabs-row {
            position: absolute;
            top: 4px;
            bottom: 4px;
            left: 4px;
            right: 4px;
            z-index: 2;
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            align-items: center;
            will-change: opacity, transform;
        }

        .am-tab-item {
            position: relative;
            width: 100%;
            height: 100%;
            display: inline-flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 2px;
            padding: 0 4px;
            border: none;
            background: transparent;
            border-radius: 9999px;
            font-family: inherit;
            font-size: 10px;
            font-weight: 500;
            color: #ffffff;
            cursor: pointer;
            outline: none;
            white-space: nowrap;
            -webkit-tap-highlight-color: transparent;
            text-shadow: 0 1px 6px rgba(0, 0, 0, 0.95), 0 0 2px rgba(0, 0, 0, 0.9);
            transition: color 0.16s ease, transform 0.16s cubic-bezier(0.22, 1, 0.36, 1);
        }

        .am-tab-item:active {
            transform: scale(0.92);
        }

        .am-tab-item[aria-selected="true"] {
            color: #ff3b30;
            font-weight: 600;
        }

        .am-tab-item svg {
            width: 20px;
            height: 20px;
            flex-shrink: 0;
            filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.85));
        }

        .am-collapsed-tab-btn {
            position: absolute;
            inset: 0;
            z-index: 3;
            display: flex;
            align-items: center;
            justify-content: center;
            border: none;
            background: transparent;
            color: #ffffff;
            cursor: pointer;
            opacity: 0;
            pointer-events: none;
            transform: scale(0.6);
            will-change: opacity, transform;
            -webkit-tap-highlight-color: transparent;
        }

        .am-collapsed-tab-btn:active {
            transform: scale(0.88);
        }

        .am-collapsed-tab-btn svg {
            width: 21px;
            height: 21px;
            filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.85));
        }

        .am-search-trigger {
            position: absolute;
            inset: 0;
            z-index: 3;
            display: flex;
            align-items: center;
            justify-content: center;
            border: none;
            background: transparent;
            color: #ffffff;
            cursor: pointer;
            will-change: opacity, transform;
            -webkit-tap-highlight-color: transparent;
        }

        .am-search-trigger:active {
            transform: scale(0.88);
        }

        .am-search-trigger svg {
            width: 22px;
            height: 22px;
            filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.85));
        }

        .am-search-form {
            position: relative;
            z-index: 2;
            display: flex;
            align-items: center;
            gap: 8px;
            width: 100%;
            height: 100%;
            padding: 0 14px;
            opacity: 0;
            pointer-events: none;
            will-change: opacity, transform;
        }

        .am-search-form svg {
            width: 17px;
            height: 17px;
            color: rgba(255, 255, 255, 0.85);
            flex-shrink: 0;
        }

        .am-search-input {
            flex: 1 1 auto;
            min-width: 0;
            border: none;
            background: transparent;
            color: #ffffff;
            font-family: inherit;
            font-size: 15px;
            font-weight: 500;
            outline: none;
            user-select: text;
            -webkit-user-select: text;
            text-shadow: 0 1px 4px rgba(0, 0, 0, 0.85);
        }

        .am-search-input::placeholder {
            color: rgba(255, 255, 255, 0.65);
        }

        .am-clear-btn {
            width: 22px;
            height: 22px;
            border-radius: 50%;
            border: none;
            background: rgba(255, 255, 255, 0.24);
            color: #ffffff;
            font-size: 12px;
            line-height: 1;
            display: none;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            flex-shrink: 0;
        }

        .am-clear-btn.visible {
            display: inline-flex;
        }

        #mini-player {
            bottom: calc(max(12px, env(safe-area-inset-bottom)) + 68px) !important;
            /* COLLAPSED DOCK ON SCROLL: mini playlist page (z19400) ke upar,
               dock (z19500) ke neeche — collapsed center me dikhna chahiye */
            z-index: 19480 !important;
            pointer-events: auto !important; /* COLLAPSED MINI TAP FIX */
        }
        /* MINI CONTROLS HIT AREA: har control pakka 44x44 button,
           icon pointer-events none taaki precise tap button par
           pade. Purana padding/negative-margin wala chhota hit
           area hata diya — wahi miss/maximize ki jad tha. */
        #mini-player .mini-right { position: relative; z-index: 3; gap: 2px !important; }
        #mini-player .am-mini-ctl {
            width: 44px !important; height: 44px !important;
            min-width: 44px; min-height: 44px;
            display: flex; align-items: center; justify-content: center;
            background: transparent; border: 0; padding: 0; margin: 0;
            cursor: pointer; pointer-events: auto !important;
            touch-action: manipulation; -webkit-tap-highlight-color: transparent;
            position: relative; z-index: 3; flex: 0 0 44px;
        }
        #mini-player .am-mini-ctl i { pointer-events: none !important; padding: 0; margin: 0; }
        /* COLLAPSED MINI TAP FIX: hidden mini (player khula/no song) dock
           row ke upar translate hota hai — invisible hote hue gole ke
           taps na roke. */
        #mini-player.hidden { pointer-events: none !important; }
        /* COLLAPSED DOCK ON SCROLL: beech wala mini tang hai, isliye
           padding/gap kam aur prev chhupa (play/next rehte hain);
           normal position par class hat-te hi sab wapas. */
        #mini-player.am-mini-collapsed { padding: 0 10px 0 6px !important; }
        #mini-player.am-mini-collapsed .mini-right { gap: 2px !important; }
        #mini-player.am-mini-collapsed .mini-right .am-mini-ctl[data-action="prev"] { display: none !important; }
        #mini-player.am-mini-collapsed .mini-left { margin-right: 8px !important; }
    `;
    document.head.appendChild(style);

    // 2. Real-Time Live Snapshot (Headings + Cards + Posters)
    const TEX_SIZE = 512;
    const ambientCanvas = document.createElement('canvas');
    ambientCanvas.width = TEX_SIZE;
    ambientCanvas.height = TEX_SIZE;
    const ambientCtx = ambientCanvas.getContext('2d');
    ambientCtx.imageSmoothingEnabled = true;

    let ambientVersion = 1;
    let lastSnapshotTime = 0;
    let trailingTimer = null;
    let settleTimer = null; /* SEARCH CIRCLE STALE FIX: slide-in ke baad wala guaranteed refresh, image-load ise clear nahi karega */
    let baseScrollY = 0;
    let currentScrollY = 0;

    const corsSafeImgCache = new Map();
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1;
    probeCanvas.height = 1;
    const probeCtx = probeCanvas.getContext('2d');

    function getActiveScrollTop() {
        /* DOCK SNAPSHOT LAYER FIX: playlist page sabse upar wali layer hai;
           uska scroll hi dock texture ko shift kare, peeche wali Home ka nahi. */
        const plPage = document.getElementById('home-saavn-pl-page');
        if (plPage) return plPage.scrollTop || 0;
        const screens = ['home-screen', 'playlist-screen', 'library-screen'];
        for (const id of screens) {
            const el = document.getElementById(id);
            if (el && el.style.display !== 'none') {
                const inner = el.querySelector('.home-content') || el;
                return inner.scrollTop || el.scrollTop || 0;
            }
        }
        return window.scrollY || 0;
    }

    function getCorsSafeImage(src) {
        if (!src) return null;
        const cached = corsSafeImgCache.get(src);
        if (cached !== undefined) return cached;

        corsSafeImgCache.set(src, null);
        const img = new Image();
        if (!src.startsWith('data:') && !src.startsWith('blob:')) {
            img.crossOrigin = 'anonymous';
        }
        img.onload = () => {
            try {
                probeCtx.clearRect(0, 0, 1, 1);
                probeCtx.drawImage(img, 0, 0, 1, 1);
                probeCtx.getImageData(0, 0, 1, 1);
                corsSafeImgCache.set(src, img);
                triggerLiveSnapshot(true);
            } catch (err) {
                corsSafeImgCache.set(src, null);
            }
        };
        img.onerror = () => corsSafeImgCache.set(src, null);
        img.src = src;
        return null;
    }

    const BUFFER_MULT = 2.5; // Current screen + 1.5 screen neeche tak pre-rendered!
    let bufferHeightPx = window.innerHeight * BUFFER_MULT;

    function paintLiveSceneSnapshot() {
        lastSnapshotTime = performance.now();
        const vw = Math.max(1, window.innerWidth);
        const vh = Math.max(1, window.innerHeight);
        bufferHeightPx = vh * BUFFER_MULT;

        const sx = TEX_SIZE / vw;
        const sy = TEX_SIZE / bufferHeightPx;
        const latestScroll = getActiveScrollTop();

        /* DOCK SNAPSHOT LAYER FIX (Vijay: playlist khulne par bars/search ke
           peeche playlist picture aa rahi thi): pehle snapshot poore document
           ke .home-card/.song-item paint karta tha — playlist page (z19400)
           ke PEECHE padi Home screen ke Top Picks cards bhi, isliye dock glass
           me wo picture dikhti thi jabki asal background playlist ka solid
           rang/gaane the. Ab sirf sabse upar wali dikhai dene wali layer
           paint hoti hai: playlist page khula ho to wahi, warna active screen.
           Shader/blue-distortion/settings bilkul untouched. */
        const plPage = document.getElementById('home-saavn-pl-page');
        let snapRoot = document;
        if (plPage) {
            snapRoot = plPage;
        } else {
            for (const id of ['home-screen', 'playlist-screen', 'library-screen']) {
                const el = document.getElementById(id);
                if (el && el.style.display !== 'none') { snapRoot = el; break; }
            }
        }
        const plSongsEl = snapRoot.querySelector ? snapRoot.querySelector('#playlist-internal-songs') : null;
        const snapSolid = plPage
            ? (getComputedStyle(plPage).backgroundColor || '#08090d')
            : (plSongsEl ? (getComputedStyle(plSongsEl).backgroundColor || '#08090d') : '#08090d');
        ambientCtx.fillStyle = snapSolid;
        ambientCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

        /* SEARCH CIRCLE STALE FIX (reopen par search circle me header picture
           atki reh jati thi): slide-in ke beech paint ho to page ka
           translateX har rect ko right shift kar deta tha — header canvas
           search-circle wale x-region me paint ho jata tha aur wahi stale
           texture reh jati thi. Snapshot hamesha SETTLED layout ka banao:
           page ka current x-offset har coordinate se ghata do. */
        const snapOffsetX = plPage ? plPage.getBoundingClientRect().left : 0;

        /* Playlist header ka silk canvas bhi asal background ka hissa hai,
           par asal screen par uske neeche .am-pl-blend (bottom 58%,
           transparent -> solid) hai — snapshot me bhi wahi blend lagao,
           warna header ka chamakta hissa dock/search ke peeche dikhta hai
           jabki asal background wahan solid rang hai. */
        const headerCanvas = snapRoot.querySelector ? snapRoot.querySelector('.am-pl-anim-header > .am-canvas-cover') : null;
        if (headerCanvas) {
            const cr = headerCanvas.getBoundingClientRect();
            if (cr.width > 0 && cr.height > 0 && cr.bottom > -80 && cr.top < bufferHeightPx) {
                const hx = (cr.left - snapOffsetX) * sx;
                const hy = cr.top * sy;
                const hw = cr.width * sx;
                const hh = cr.height * sy;
                try { ambientCtx.drawImage(headerCanvas, hx, hy, hw, hh); } catch (e) {}
                const blendH = hh * 0.58;
                const blendY = hy + hh - blendH;
                const grad = ambientCtx.createLinearGradient(0, blendY, 0, hy + hh);
                const _solidClear = snapSolid.replace(/^rgb\(/, 'rgba(').replace(/\)$/, ',0)');
                grad.addColorStop(0, _solidClear);
                grad.addColorStop(0.34, _solidClear);
                grad.addColorStop(1, snapSolid);
                ambientCtx.fillStyle = grad;
                ambientCtx.fillRect(hx, blendY, hw, blendH);
            }
        }

        /* GLASS DISTORTION RESTORE (Vijay: niche bars ki distortion
           kaha gayi): snapshot sirf .home-card/.song-item ke <img>
           paint karta tha. Top Picks/Library covers ab animated
           <canvas class="am-canvas-cover"> hain aur Library cards
           .am-lib-card hain — wo texture me aate hi nahi the, isliye
           dock ke peeche solid rang (#08090d) reh jata tha aur
           refraction/distortion dikhna band ho gaya (shader wahi tha,
           texture khali thi). Ab active layer ke saare cover canvas +
           images paint hote hain. Shader/blue distortion/settings
           bilkul unchanged. */
        const mediaRoot = isSearchOpen
            ? (document.getElementById('global-search-results') || snapRoot)
            : snapRoot;
        if (mediaRoot.querySelectorAll) {
            mediaRoot.querySelectorAll('.am-grad-cover').forEach((el) => {
                const r = el.getBoundingClientRect();
                if (r.width <= 0 || r.height <= 0 || r.bottom < -80 || r.top > bufferHeightPx) return;
                if (r.right - snapOffsetX < 0 || r.left - snapOffsetX > vw) return;
                const g = getComputedStyle(el).getPropertyValue('--g2').trim();
                ambientCtx.fillStyle = g || '#2a2a3a';
                ambientCtx.fillRect((r.left - snapOffsetX) * sx, r.top * sy, r.width * sx, r.height * sy);
            });
            mediaRoot.querySelectorAll('canvas.am-canvas-cover, img').forEach((el) => {
                if (el === headerCanvas) return;
                if (el.closest && el.closest('#mini-player, #am-liquid-glass-dock-wrap, #player-screen')) return;
                const r = el.getBoundingClientRect();
                if (r.width <= 0 || r.height <= 0 || r.bottom < -80 || r.top > bufferHeightPx) return;
                if (r.right - snapOffsetX < 0 || r.left - snapOffsetX > vw) return;
                const x = (r.left - snapOffsetX) * sx, y = r.top * sy;
                const w = r.width * sx, h = r.height * sy;
                if (el.tagName === 'CANVAS') {
                    try { ambientCtx.drawImage(el, x, y, w, h); } catch (e) {}
                } else {
                    const safeImg = getCorsSafeImage(el.currentSrc || el.src);
                    if (safeImg) ambientCtx.drawImage(safeImg, x, y, w, h);
                    else { ambientCtx.fillStyle = '#1c1c1e'; ambientCtx.fillRect(x, y, w, h); }
                }
            });
        }

        snapRoot.querySelectorAll('h1, h2').forEach((h) => {
            const hr = h.getBoundingClientRect();
            if (hr.width <= 0 || hr.bottom < -40 || hr.top > bufferHeightPx) return;

            ambientCtx.fillStyle = '#ffffff';
            ambientCtx.font = `700 ${Math.max(8, Math.round(22 * sy))}px -apple-system, sans-serif`;
            ambientCtx.fillText(h.textContent.trim(), (hr.left - snapOffsetX) * sx, hr.top * sy + 18 * sy);
        });

        const visibleCards = plPage ? snapRoot.querySelectorAll('#hsp-tracks > div')
            : (isSearchOpen
                ? document.querySelectorAll('#global-search-results .home-card, #global-search-results .song-item, #global-search-results .playlist-card')
                : snapRoot.querySelectorAll('.home-card, .song-item, .playlist-card, .am-lib-card'));
        visibleCards.forEach((el) => {

            if (isSearchOpen && !el.closest('#global-search-results')) return;

            const rect = el.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0 || rect.bottom < -80 || rect.top > bufferHeightPx) return;


            const imgEl = el.querySelector('img');
            if (imgEl) {
                const ir = imgEl.getBoundingClientRect();
                if (ir.right - snapOffsetX < 0 || ir.left - snapOffsetX > vw) return;
                const ix = (ir.left - snapOffsetX) * sx;
                const iy = ir.top * sy;
                const iw = ir.width * sx;
                const ih = ir.height * sy;

                const safeImg = getCorsSafeImage(imgEl.currentSrc || imgEl.src);
                if (safeImg) {
                    ambientCtx.drawImage(safeImg, ix, iy, iw, ih);
                } else {
                    ambientCtx.fillStyle = '#1c1c1e';
                    ambientCtx.fillRect(ix, iy, iw, ih);
                }
            }

            const titleEl = el.querySelector('h4, p, .am-lib-card-title') || (plPage ? el.querySelector('div div') : null);
            if (titleEl && titleEl.textContent.trim()) {
                const tr = titleEl.getBoundingClientRect();
                ambientCtx.fillStyle = '#ffffff';
                ambientCtx.font = `600 ${Math.max(6, Math.round(13 * sy))}px -apple-system, sans-serif`;
                ambientCtx.fillText(titleEl.textContent.trim(), (tr.left - snapOffsetX) * sx, tr.top * sy + 11 * sy, rect.width * sx);
            }
        });

        baseScrollY = latestScroll;
        currentScrollY = latestScroll;
        ambientVersion++;
        /* SEARCH CIRCLE STALE FIX: paint ke baad dock loop jagana zaroori hai.
           Pehle ambientVersion badh jata tha par settled loop sota rehta tha,
           isliye nayi texture GPU par upload hi nahi hoti thi — purani
           (header/home picture wali) texture search circle me atki rehti
           thi, aur resize/scroll par hi theek hoti thi. */
        try { if (typeof wakeDock === 'function') wakeDock(); } catch (e) {}
    }

    let isScrollingNow = false;
    let scrollEndTimer = null;

    function triggerLiveSnapshot(force = false) {
        if (force) {
            if (trailingTimer) clearTimeout(trailingTimer);
            paintLiveSceneSnapshot();
            return;
        }
        // Agar scroll chal raha hai, toh DOM snapshot mat lo — sirf GPU u_scrollDelta se shift hoga!
        if (isScrollingNow) return;

        if (trailingTimer) clearTimeout(trailingTimer);
        trailingTimer = setTimeout(() => {
            if (!isScrollingNow) paintLiveSceneSnapshot();
        }, 120);
    }

    function scheduleSnapshot(delay = 50) {
        if (delay === 0) {
            triggerLiveSnapshot(true);
        } else {
            /* SEARCH CIRCLE STALE FIX: ye guaranteed settle-refresh hai
               (slide-in/tracks ke baad). Alag timer rakho taaki beech me
               image-load wala triggerLiveSnapshot(true) ise clear na kar de
               — pehle wahi hota tha aur final refresh kabhi chalta hi nahi tha. */
            if (settleTimer) clearTimeout(settleTimer);
            settleTimer = setTimeout(() => {
                settleTimer = null;
                requestAnimationFrame(() => paintLiveSceneSnapshot());
            }, delay);
        }
    }

    /* Playlist open/close/detail par bahar se snapshot refresh ke liye */
    window.__amDockSnapshot = scheduleSnapshot;

    document.addEventListener('scroll', () => {
        currentScrollY = getActiveScrollTop();
        isScrollingNow = true;

        // GPU ko turant jagao (Sirf u_scrollDelta uniform update hoga, ZERO DOM lag!)
        if (typeof wakeDock === 'function') wakeDock();

        if (scrollEndTimer) clearTimeout(scrollEndTimer);
        scrollEndTimer = setTimeout(() => {
            isScrollingNow = false;
            paintLiveSceneSnapshot();
            if (typeof wakeDock === 'function') wakeDock();
        }, 140);
    }, { passive: true, capture: true });


    document.addEventListener('load', (e) => {
        if (e.target && e.target.tagName === 'IMG') triggerLiveSnapshot(true);
    }, true);

    // 3. Build Dock DOM
    const glyph = (d) => `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="${d}" />
        </svg>
    `;

    const navItems = [
        { value: 'home', appTab: 'home', label: 'Home', icon: glyph('M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z') },
        { value: 'browse', appTab: 'all-songs', label: 'Browse', icon: glyph('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.2 7.8-2.1 5.3-5.3 2.1 2.1-5.3 5.3-2.1z') },
        { value: 'library', appTab: 'library', label: 'Library', icon: glyph('m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5') }
    ];
    const searchIcon = glyph('M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zm5-2 4 4');

    const wrap = document.createElement('div');
    wrap.id = 'am-liquid-glass-dock-wrap';

    const dock = document.createElement('div');
    dock.className = 'am-glass-dock';

    const glCanvas = document.createElement('canvas');
    glCanvas.className = 'am-dock-webgl';
    dock.appendChild(glCanvas);

    const tabsShell = document.createElement('div');
    tabsShell.className = 'am-glass-shell am-tabs-shell';

    const indicator = document.createElement('div');
    indicator.className = 'am-tab-indicator';
    tabsShell.appendChild(indicator);

    /* BAR SHINE ON SWITCH: dono shells par ek-ek shine band (upar CSS) */
    const tabsShine = document.createElement('div');
    tabsShine.className = 'am-bar-shine';
    tabsShell.appendChild(tabsShine);

    const tabsRow = document.createElement('div');
    tabsRow.className = 'am-tabs-row';
    tabsRow.setAttribute('role', 'tablist');

    const collapsedBtn = document.createElement('button');
    collapsedBtn.type = 'button';
    collapsedBtn.className = 'am-collapsed-tab-btn';
    collapsedBtn.setAttribute('aria-label', 'Back to tabs');

    const searchShell = document.createElement('div');
    searchShell.className = 'am-glass-shell am-search-shell';

    const searchTrigger = document.createElement('button');
    searchTrigger.type = 'button';
    searchTrigger.className = 'am-search-trigger';
    searchTrigger.innerHTML = searchIcon;

    const searchForm = document.createElement('div');
    searchForm.className = 'am-search-form';
    searchForm.innerHTML = `${searchIcon}`;

    const dockInput = document.createElement('input');
    dockInput.type = 'search';
    dockInput.className = 'am-search-input';
    dockInput.placeholder = 'Search JioSaavn, Audius & Cloud...';

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'am-clear-btn';
    clearBtn.textContent = '✕';

    searchForm.appendChild(dockInput);
    searchForm.appendChild(clearBtn);
    searchShell.appendChild(searchTrigger);
    searchShell.appendChild(searchForm);

    const searchShine = document.createElement('div');
    searchShine.className = 'am-bar-shine';
    searchShell.appendChild(searchShine);

    let currentTab = 'home';
    let isSearchOpen = false;
    let isDraggingPill = false;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const metrics = { dockW: 366, dockLeft: 12, dockTop: 760, tabCenters: [52, 151, 250], tabWidths: [94, 94, 94] };
    const pillSpring = { x: 4, w: 94, tx: 4, tw: 94, vx: 0, vw: 0 };
    /* SWITCH BUBBLE TRANSIT (Vijay: switch hote time bubble fully
       transparent + thoda bada, dusre tab par settle hote hi normal
       size + blur wapas). Sirf pill geometry/alpha badalta hai;
       shader/blue distortion/settings untouched. Tunable: */
    const AM_BUBBLE_SCALE_X = 1.12;   // transit me bubble width scale
    const AM_BUBBLE_SCALE_Y = 1.15;   // transit me bubble height scale (50 -> 57.5, shell 58 ke andar)
    const AM_BUBBLE_CSS_ALPHA = 0;    // transit peak par CSS bubble (fill/border/shadow) fully transparent
    const AM_BUBBLE_SHADER_ALPHA = 0.45; // shader lens halka bacha rehta hai taaki bada clear bubble dikhe
    let bubbleTransit = 0;            // 0 = settled (normal+blur), 1 = full transit (bada+transparent)
    /* SWITCH BUBBLE NO BOUNCE (Vijay: tab switch par bubble aage-pichhe
       bounce hoke rukta hai, aisa na ho). Pill position/width ab exact
       critically-damped spring se chalta hai — target ko cross hi nahi
       karta, overshoot zero. Drag-release/retarget par bachi velocity
       target paar le jaye to wahi ruk jata hai (velocity zero).
       Sirf pill switch scoped hai; search morph + shader/settings
       untouched. Tunable (per-frame omega, bada = tez settle): */
    const AM_BUBBLE_OMEGA = 0.35;      // tab switch settle speed
    const AM_BUBBLE_OMEGA_DRAG = 0.60; // finger drag me tight follow
    /* BAR STRETCH BOTH SIDES (Vijay correction: bar one side nahi
       jata — slight stretch both sides simultaneously, phir original
       size). Directional shift bilkul nahi; poora dock (tab pill +
       search gola) center origin se halka scaleX stretch hota hai,
       dono kinare ek saath bahar, critically-damped wapas original
       size, bounce nahi. Mini player stable. Glass shader/logic/
       settings + bubble transit bilkul unchanged. Tunable: */
    const AM_BAR_SCALE_X = 1.018;   // transit peak par bar ka stretch (dono side)
    const AM_BAR_OMEGA = 0.30;      // bar ke stretch ka settle speed (bada = tez)
    /* BAR SHINE ON SWITCH (Vijay: 'Wo halka shine bhi kre'): stretch
       ke saath bubble ke peeche-peeche ek halki highlight sweep,
       settle par fade out — garish bilkul nahi. Tunable: */
    const AM_BAR_SHINE_OPACITY = 0.30; // transit peak par shine ki max opacity (halka rakha hai)
    const barSpring = { s: 0, vs: 0 }; // s = scaleX-1, center origin = dono side barabar
    function stepBubbleNoBounce(pos, vel, target, omega) {
        const err = pos - target;
        const coeff = vel + omega * err;
        const decay = Math.exp(-omega);
        const next = target + (err + coeff) * decay;
        if ((err < 0 && next > target) || (err > 0 && next < target)) {
            return [target, 0]; // target paar nahi — bounce khatam
        }
        return [next, (vel - omega * coeff) * decay];
    }
    const morphSpring = { t: 0, target: 0, v: 0 };
    /* SEARCH NO BOUNCE + COLLAPSED DOCK ON SCROLL (Vijay):
       State machine — teeno state, command wahi jo diya jaye:
         NORMAL    : mini upar, tab pill (full) + search gola (58)
         SEARCH    : mini upar, left gola (last tab) + search bar (full)
         COLLAPSED : left gola (last tab) + mini beech me + search gola
       Scroll down -> COLLAPSED. Restore gole click par (tab gola ->
       NORMAL, search gola -> SEARCH pura khulega, normal tabs NAHI) YA
       page ke TOP par pahunchne par -> NORMAL (SCROLL TOP RESTORE
       NORMAL, Vijay 2026-12-31). Scroll up beech me ruk jaye to
       auto-expand NAHI, sirf top reach par. Saare transitions
       critically-damped (stepBubbleNoBounce), overshoot/bounce zero.
       Shader/blue distortion/settings untouched, geometry/morph only. */
    const AM_MORPH_OMEGA = 0.30;     // search open/close + collapse settle speed
    const AM_COLLAPSE_SCROLL_PX = 28; // itna scroll down -> collapse
    const AM_COLLAPSE_MIN_Y = 60;     // top ke paas collapse nahi
    const AM_TOP_RESTORE_Y = 4;       // SCROLL TOP RESTORE NORMAL: itne px ke andar = page top, NORMAL wapas
    let dockCollapsed = false;
    const collapseSpring = { t: 0, target: 0, v: 0 };
    const leftSpring = { w: 0, target: 0, v: 0 }; // tabs shell width, alag spring taaki collapsed->search me left gola 58 hi rahe, bulge na ho
    let suppressCollapseUntil = 0;
    const miniEl = document.getElementById('mini-player');
    function updateLeftTarget() {
        leftSpring.target = (isSearchOpen || dockCollapsed) ? 58 : (metrics.dockW - 68);
    }
    const buttons = new Map();

    function getExactPillTarget(tabVal) {
        const idx = navItems.findIndex(i => i.value === tabVal);
        const safeIdx = idx >= 0 ? idx : 0;
        const fullTabsW = metrics.dockW - 68;
        const innerW = fullTabsW - 8; // Matches left: 4px; right: 4px on .am-tabs-row
        const slotW = innerW / 3;
        return {
            x: 4 + safeIdx * slotW,
            w: slotW
        };
    }

    let lastViewportW = window.innerWidth;
    function measureLayout() {
        lastViewportW = window.innerWidth;
        const dockRect = dock.getBoundingClientRect();
        /* BAR STRETCH BOTH SIDES: measure stretch ke beech ho to rect
           chaura milega — base geometry wapas nikalo taaki metrics
           kabhi drift na karein. */
        const barScaleNow = 1 + barSpring.s;
        /* DOCK RESTORE GLITCH FIX: metrics kabhi viewport se chaure
           nahi — pen preview 389px ho aur measure purani 404 width
           par atka ho to tab pill + search gola kul mila kar screen
           se bahar jata tha, search right se clip. Har measure par
           100vw-22 se clamp pakka. */
        metrics.dockW = Math.min(
            (dockRect.width / barScaleNow) || 404,
            404,
            Math.max(280, window.innerWidth - 22)
        );
        metrics.dockLeft = dockRect.left + (dockRect.width - metrics.dockW) * 0.5; /* center-origin stretch: center wahi, base left wapas */
        metrics.dockTop = dockRect.top;

        glCanvas.width = Math.round(metrics.dockW * dpr);
        glCanvas.height = Math.round(58 * dpr);

        const fullTabsW = metrics.dockW - 68;
        const innerW = fullTabsW - 8;
        const slotW = innerW / 3;
        metrics.tabWidths = [slotW, slotW, slotW];
        metrics.tabCenters = [4 + slotW * 0.5, 4 + slotW * 1.5, 4 + slotW * 2.5];

        updateLeftTarget();
        if (!leftSpring.w) leftSpring.w = leftSpring.target;
        const target = getExactPillTarget(currentTab);
        pillSpring.tx = target.x;
        pillSpring.tw = target.w;
        if (!isDraggingPill) {
            pillSpring.x = pillSpring.tx;
            pillSpring.w = pillSpring.tw;
        }
    }

    function updateCollapsedIcon() {
        const activeObj = navItems.find(i => i.value === currentTab) || navItems[0];
        collapsedBtn.innerHTML = activeObj.icon;
    }

    function selectDockTab(nextTab, triggerSwitch = true) {
        const changed = currentTab !== nextTab;
        currentTab = nextTab;
        buttons.forEach((btn, val) => {
            const sel = val === currentTab;
            btn.setAttribute('aria-selected', String(sel));
            btn.tabIndex = sel ? 0 : -1;
        });
        updateCollapsedIcon();

        const target = getExactPillTarget(currentTab);
        pillSpring.tx = target.x;
        pillSpring.tw = target.w;

        if (typeof wakeDock === 'function') wakeDock();

        const navObj = navItems.find(i => i.value === nextTab);
        if (changed && triggerSwitch && navObj && typeof switchTab === 'function') {
            switchTab(navObj.appTab);
        }
        if (changed) scheduleSnapshot(0);
    }

    navItems.forEach((item) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'am-tab-item';
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', String(item.value === currentTab));
        btn.innerHTML = `${item.icon}<span>${item.label}</span>`;
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            selectDockTab(item.value, true);
        });
        buttons.set(item.value, btn);
        tabsRow.appendChild(btn);
    });

    // Finger-Slide Pill Gesture
    tabsShell.addEventListener('touchstart', (e) => {
        if (isSearchOpen || dockCollapsed || collapseSpring.t > 0.05 || e.touches.length !== 1) return;
        isDraggingPill = true;
    }, { passive: true });

    tabsShell.addEventListener('touchmove', (e) => {
        if (!isDraggingPill || isSearchOpen || dockCollapsed || e.touches.length !== 1) return;
        const fullTabsW = metrics.dockW - 68;
        const touchX = metrics.dockW * 0.5 + (e.touches[0].clientX - metrics.dockLeft - metrics.dockW * 0.5) / (1 + barSpring.s); /* BAR STRETCH BOTH SIDES: stretched bar se base coords */
        const clampedX = Math.max(4, Math.min(fullTabsW - pillSpring.w - 4, touchX - pillSpring.w * 0.5));
        pillSpring.tx = clampedX;

        const pillCenter = clampedX + pillSpring.w * 0.5;
        let closestTab = currentTab;
        let minDist = Infinity;
        navItems.forEach((item, i) => {
            const dist = Math.abs(pillCenter - metrics.tabCenters[i]);
            if (dist < minDist) {
                minDist = dist;
                closestTab = item.value;
            }
        });
        if (closestTab !== currentTab) {
            currentTab = closestTab;
            buttons.forEach((btn, val) => btn.setAttribute('aria-selected', String(val === currentTab)));
            updateCollapsedIcon();
        }
    }, { passive: true });

    tabsShell.addEventListener('touchend', () => {
        if (!isDraggingPill) return;
        isDraggingPill = false;
        selectDockTab(currentTab, true);
    }, { passive: true });

    tabsShell.appendChild(tabsRow);
    tabsShell.appendChild(collapsedBtn);

    dock.appendChild(tabsShell);
    dock.appendChild(searchShell);
    wrap.appendChild(dock);
    document.body.appendChild(wrap);

    function openMorphSearch(e) {
        if (e) e.stopPropagation();
        if (isSearchOpen) return;
        isSearchOpen = true;
        searchOpen = true;
        morphSpring.target = 1;
        /* COLLAPSED DOCK: search gole ka command = SEARCH pura khule.
           Collapse khulta hai (mini upar jata hai) par morph search ki
           taraf jata hai — normal tabs position NAHI aati, left gola
           last-tab wala hi rehta hai (back button). */
        dockCollapsed = false;
        collapseSpring.target = 0;
        suppressCollapseUntil = performance.now() + 900;
        updateLeftTarget();
        if (miniEl) miniEl.classList.remove('am-mini-collapsed');

        // 1. Dock morph turant start karo (Zero delay)
        if (typeof wakeDock === 'function') wakeDock();

        // 2. Background screens (Home/Browse/Library) turant hide karo taaki neeche na dikhein
        document.body.classList.add('search-active');
        ['home-screen', 'playlist-screen', 'library-screen'].forEach(id => {
            const sc = document.getElementById(id);
            if (sc) sc.style.setProperty('visibility', 'hidden', 'important');
        });

        let tray = document.getElementById('global-search-results');
        if (!tray) {
            tray = document.createElement('div');
            tray.id = 'global-search-results';
        }
        if (tray.parentElement !== document.body) {
            document.body.appendChild(tray);
        }

        tray.style.cssText = `
            display: block !important;
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            right: 0 !important;
            bottom: 0 !important;
            width: 100% !important;
            height: 100% !important;
            box-sizing: border-box !important;
            background: #000000 !important;
            z-index: 19450 !important; /* playlist page (19400) ke upar, dock (19500) ke neeche — search pura khule */
            overflow-y: auto !important;
            -webkit-overflow-scrolling: touch !important;
            padding: 20px 0 80px 0 !important;
        `;


        // 3. Heavy recent-history render ko agle frame par daalo taaki morph freeze na ho
        requestAnimationFrame(() => {
            if (isSearchOpen && typeof renderRecentSearchHistoryTray === 'function') {
                renderRecentSearchHistoryTray(tray);
            }
            if (typeof scheduleSnapshot === 'function') scheduleSnapshot(0);
        });

        // 4. Single clean focus (iOS gesture ke andar)
        dockInput.focus({ preventScroll: true });
    }


    function closeMorphSearch(e) {
        if (e) e.stopPropagation();
        isSearchOpen = false;
        searchOpen = false;
        morphSpring.target = 0;
        dockCollapsed = false;
        collapseSpring.target = 0;
        suppressCollapseUntil = performance.now() + 900;
        updateLeftTarget();

        // Turant close morph start karo
        if (typeof wakeDock === 'function') wakeDock();

        dockInput.blur();
        dockInput.value = '';
        clearBtn.classList.remove('visible');

        const legacyInput = document.getElementById('app-search-input');
        if (legacyInput) legacyInput.value = '';

        // Tray ko turant hide karo, DOM cleanup thoda baad mein
        const tray = document.getElementById('global-search-results');
        if (tray) tray.style.setProperty('display', 'none', 'important');

        document.body.classList.remove('search-active');
        ['home-screen', 'playlist-screen', 'library-screen'].forEach(id => {
            const sc = document.getElementById(id);
            if (sc) sc.style.removeProperty('visibility');
        });

        setTimeout(() => {
            if (!isSearchOpen && tray) tray.innerHTML = '';
            if (typeof closeSearchStack === 'function') closeSearchStack();
            scheduleSnapshot(0);
        }, 180);
    }

    /* COLLAPSED DOCK ON SCROLL: state badalne ke ekmatra raaste.
       setDockCollapsed(true) sirf scroll-down se; restore gole click se
       (tab gola -> NORMAL yahan, search gola -> openMorphSearch) ya
       SCROLL TOP RESTORE NORMAL se (page top -> NORMAL). */
    function setDockCollapsed(on) {
        if (dockCollapsed === on) return;
        dockCollapsed = on;
        collapseSpring.target = on ? 1 : 0;
        if (!on) suppressCollapseUntil = performance.now() + 900;
        updateLeftTarget();
        collapsedBtn.setAttribute('aria-label', on ? 'Show tabs' : 'Back to tabs');
        if (miniEl) miniEl.classList.toggle('am-mini-collapsed', on);
        if (!on) {
            /* DOCK RESTORE GLITCH FIX: NORMAL wapas aate hi snapshot
               fresh lo + morph settle ke baad ek aur — warna collapsed
               time ki purani texture (artwork thumbnail) Home icon ke
               peeche atki dikhti thi. Width bhi dobara measure. */
            measureLayout();
            scheduleSnapshot(0);
            scheduleSnapshot(420);
        }
        if (typeof wakeDock === 'function') wakeDock();
    }

    searchTrigger.addEventListener('click', openMorphSearch);
    collapsedBtn.addEventListener('click', (e) => {
        if (isSearchOpen) closeMorphSearch(e);       // SEARCH me left gola = back -> NORMAL
        else if (dockCollapsed) { e.stopPropagation(); setDockCollapsed(false); } // COLLAPSED me tab gola -> NORMAL
    });


    dockInput.addEventListener('input', () => {
        clearBtn.classList.toggle('visible', dockInput.value.length > 0);
        const legacyInput = document.getElementById('app-search-input');
        if (legacyInput) legacyInput.value = dockInput.value;
        if (typeof window.handleHybridSearch === 'function') {
            window.handleHybridSearch();
        } else if (typeof handleHybridSearch === 'function') {
            handleHybridSearch();
        }
    });

    dockInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') dockInput.blur();
    });

    clearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        dockInput.value = '';
        clearBtn.classList.remove('visible');
        const legacyInput = document.getElementById('app-search-input');
        if (legacyInput) legacyInput.value = '';
        if (typeof window.handleHybridSearch === 'function') {
            window.handleHybridSearch();
        }
        dockInput.focus();
    });

    const origPlayCloud = window.playSelectedCloudSong;
    if (typeof origPlayCloud === 'function') {
        window.playSelectedCloudSong = function(song, opts) { /* MINI NEXT NO MAXIMIZE: opts aage bhejo, warna noMaximize kho jata tha (yahi bug tha) */
            origPlayCloud(song, opts);
            if (isSearchOpen) closeMorphSearch();
        };
    }

    const origLoadInSearch = window.loadSong;
    if (typeof origLoadInSearch === 'function') {
        window.loadSong = function(idx) {
            origLoadInSearch(idx);
            if (isSearchOpen) closeMorphSearch();
        };
    }

    // 4. Single Unified WebGL2 Shader
    let gl = glCanvas.getContext('webgl2', {
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance'
    });

    if (!gl) dock.classList.add('am-glass-fallback'); /* GLASS DISTORTION RESTORE: WebGL na mile to frosted fallback, bars khali na dikhein */
    const vs = gl ? `#version 300 es
        in vec2 a_pos;
        void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
    ` : '';

    const fs = gl ? `#version 300 es
        precision highp float;
        uniform sampler2D u_tex;
        uniform vec2 u_size;
        uniform vec2 u_origin;
        uniform vec2 u_viewport;
        uniform float u_scrollDelta;
        uniform vec4 u_leftShell;
        uniform vec4 u_rightShell;
        uniform vec4 u_pill;
        uniform float u_pillAlpha;
        out vec4 fragColor;

        float sdPill(vec2 p, vec2 c, vec2 h) {
            float r = min(h.x, h.y);
            vec2 q = abs(p - c) - (h - vec2(r));
            return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
        }

        vec3 sampleBg(vec2 screenPx) {
            vec2 shifted = vec2(screenPx.x, screenPx.y + u_scrollDelta);
            vec2 uv = clamp(shifted / max(u_viewport, vec2(1.0)), 0.002, 0.998);
            return texture(u_tex, uv).rgb;
        }

        void main() {
            vec2 localPx = vec2(gl_FragCoord.x, u_size.y - gl_FragCoord.y);
            float dLeft = sdPill(localPx, u_leftShell.xy, u_leftShell.zw);
            float dRight = sdPill(localPx, u_rightShell.xy, u_rightShell.zw);

            if (dLeft > 0.0 && dRight > 0.0) {
                fragColor = vec4(0.0);
                return;
            }

            bool isLeft = (dLeft <= dRight);
            vec4 shell = isLeft ? u_leftShell : u_rightShell;
            float dOuter = isLeft ? dLeft : dRight;

            vec2 eps = vec2(1.0, 0.0);
            vec2 gradOuter = normalize(vec2(
                sdPill(localPx + eps.xy, shell.xy, shell.zw) - sdPill(localPx - eps.xy, shell.xy, shell.zw),
                sdPill(localPx + eps.yx, shell.xy, shell.zw) - sdPill(localPx - eps.yx, shell.xy, shell.zw)
            ) + 1e-5);

            float rimWidth = shell.w * 0.34;
            float rim = smoothstep(-rimWidth, 0.0, dOuter);
            float bend = rim * rim * rim;
            vec2 offset = -gradOuter * (bend * 46.0) + (shell.xy - localPx) * 0.08;

            float inPill = 0.0;
            float pillHighlight = 0.0;
            if (isLeft && u_pillAlpha > 0.01) {
                float dPill = sdPill(localPx, u_pill.xy, u_pill.zw);
                if (dPill < 0.0) {
                    inPill = u_pillAlpha;
                    vec2 gradPill = normalize(vec2(
                        sdPill(localPx + eps.xy, u_pill.xy, u_pill.zw) - sdPill(localPx - eps.xy, u_pill.xy, u_pill.zw),
                        sdPill(localPx + eps.yx, u_pill.xy, u_pill.zw) - sdPill(localPx - eps.yx, u_pill.xy, u_pill.zw)
                    ) + 1e-5);
                    float rimP = smoothstep(-u_pill.w * 0.48, 0.0, dPill);
                    float bendP = rimP * rimP;
                    offset += (-gradPill * (bendP * 18.0) + (u_pill.xy - localPx) * 0.12) * u_pillAlpha;
                    pillHighlight = smoothstep(-2.4, 0.0, dPill) * 0.34 * u_pillAlpha;
                }
            }

            vec2 screenPx = u_origin + localPx;
            float blurR = 2.0;
            float disp = 1.0 + (bend * 0.85);

            vec3 c0 = vec3(
                sampleBg(screenPx + offset * disp).r,
                sampleBg(screenPx + offset).g,
                sampleBg(screenPx + offset / disp).b
            );
            vec3 c1 = sampleBg(screenPx + offset + vec2(blurR, 0.0));
            vec3 c2 = sampleBg(screenPx + offset + vec2(-blurR, 0.0));
            vec3 c3 = sampleBg(screenPx + offset + vec2(0.0, blurR));
            vec3 c4 = sampleBg(screenPx + offset + vec2(0.0, -blurR));
            vec3 c5 = sampleBg(screenPx + offset + vec2(blurR * 0.7, blurR * 0.7));
            vec3 c6 = sampleBg(screenPx + offset + vec2(-blurR * 0.7, blurR * 0.7));
            vec3 c7 = sampleBg(screenPx + offset + vec2(blurR * 0.7, -blurR * 0.7));
            vec3 c8 = sampleBg(screenPx + offset + vec2(-blurR * 0.7, -blurR * 0.7));
            vec3 col = (c0 * 2.0 + c1 + c2 + c3 + c4 + c5 + c6 + c7 + c8) / 10.0;

            col = mix(col, vec3(1.0), 0.05 + inPill * 0.07);
            float topSheen = smoothstep(u_size.y * 0.38, 0.0, localPx.y) * 0.08;
            col += vec3(topSheen + smoothstep(-2.2, 0.0, dOuter) * 0.26 + pillHighlight);

            float edgeAlpha = 1.0 - smoothstep(-1.2, 0.2, dOuter);
            fragColor = vec4(col, edgeAlpha);
        }
    ` : '';


    let uSize, uOrigin, uViewport, uScrollDelta, uLeftShell, uRightShell, uPill, uPillAlpha, tex;
    let uploadedVersion = ambientVersion;
    if (gl) {
    function compile(type, src) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ambientCanvas);

    uSize = gl.getUniformLocation(prog, 'u_size');
    uOrigin = gl.getUniformLocation(prog, 'u_origin');
    uViewport = gl.getUniformLocation(prog, 'u_viewport');
    uScrollDelta = gl.getUniformLocation(prog, 'u_scrollDelta');
    uLeftShell = gl.getUniformLocation(prog, 'u_leftShell');
    uRightShell = gl.getUniformLocation(prog, 'u_rightShell');
    uPill = gl.getUniformLocation(prog, 'u_pill');
    uPillAlpha = gl.getUniformLocation(prog, 'u_pillAlpha');
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl = null;
        dock.classList.add('am-glass-fallback');
    }
    } /* if (gl) */

    updateCollapsedIcon();
    measureLayout();
    paintLiveSceneSnapshot();
    setTimeout(() => {
        measureLayout();
        paintLiveSceneSnapshot();
    }, 250);
    window.addEventListener('resize', () => {
        measureLayout();
        triggerLiveSnapshot(true);
    });

    // 5. Unified 120fps Spring Physics Loop (With Idle-Sleep Mode)
    let rafId = null;
    let isLoopActive = false;

    function wakeDock() {
        if (!isLoopActive) {
            isLoopActive = true;
            rafId = requestAnimationFrame(animate);
        }
    }

    function animate() {
        /* DOCK RESTORE GLITCH FIX: preview/viewport width badli ho
           (resize event miss bhi ho jaye) to geometry turant nayi
           width par — dock kabhi screen se chaura nahi. */
        if (window.innerWidth !== lastViewportW) measureLayout();
        /* SCROLL TOP RESTORE NORMAL (Vijay 2026-12-31): collapsed ho aur
           active page top par ho (scroll karke pahunche, ya top wala page
           khul gaya) to NORMAL — mini upar, tab pill khula, search gola.
           Search khula ho to haath nahi. Morph wahi critically-damped
           spring se hoga, bounce nahi. */
        if (dockCollapsed && !isSearchOpen && getActiveScrollTop() <= AM_TOP_RESTORE_Y) {
            setDockCollapsed(false);
        }
        /* SEARCH NO BOUNCE: purana underdamped spring (0.22/0.72, clamp
           1.04) overshoot karta tha — wahi bounce tha. Ab bubble jaisa
           exact critically-damped: target cross hi nahi hota. Collapse
           aur left-shell width bhi wahi, koi bounce kahin nahi. */
        [morphSpring.t, morphSpring.v] = stepBubbleNoBounce(morphSpring.t, morphSpring.v, morphSpring.target, AM_MORPH_OMEGA);
        if (Math.abs(morphSpring.target - morphSpring.t) < 0.001 && Math.abs(morphSpring.v) < 0.001) { morphSpring.t = morphSpring.target; morphSpring.v = 0; }
        [collapseSpring.t, collapseSpring.v] = stepBubbleNoBounce(collapseSpring.t, collapseSpring.v, collapseSpring.target, AM_MORPH_OMEGA);
        if (Math.abs(collapseSpring.target - collapseSpring.t) < 0.001 && Math.abs(collapseSpring.v) < 0.001) { collapseSpring.t = collapseSpring.target; collapseSpring.v = 0; }
        [leftSpring.w, leftSpring.v] = stepBubbleNoBounce(leftSpring.w, leftSpring.v, leftSpring.target, AM_MORPH_OMEGA);
        if (Math.abs(leftSpring.target - leftSpring.w) < 0.05 && Math.abs(leftSpring.v) < 0.05) { leftSpring.w = leftSpring.target; leftSpring.v = 0; }
        const m = Math.max(0, Math.min(1, morphSpring.t));
        const c = Math.max(0, Math.min(1, collapseSpring.t));

        const fullTabsW = metrics.dockW - 68;
        const leftW = leftSpring.w;
        const rightW = 58 + (fullTabsW - 58) * m;

        /* COLLAPSED DOCK: mini upar (full width, dock+68) se beech me
           (dono golon ke beech, dock wali row, 54 height center) aata
           hai. c monotonic hai, isliye mini kabhi bounce nahi karta.
           Mini hidden ho (koi gaana nahi/player khula) to beech khali
           rehta hai, gole waisi hi — geometry phir bhi set rehti hai
           taaki gaana shuru ho to mini sahi jagah dikhe. */
        if (miniEl) {
            const dockBottomOff = Math.max(0, window.innerHeight - (metrics.dockTop + 58)) || 12;
            const miniW = Math.min(Math.max(150, metrics.dockW - 136 * c), Math.max(280, window.innerWidth - 22));
            miniEl.style.setProperty('width', `${miniW}px`, 'important');
            miniEl.style.setProperty('bottom', `${dockBottomOff + 68 - 66 * c}px`, 'important');
            miniEl.classList.toggle('am-mini-collapsed', c > 0.5); // prev button aadhe raaste par hi gayab/wapas, pop nahi
        }

        tabsShell.style.width = `${leftW}px`;
        searchShell.style.width = `${rightW}px`;

        const tabFade = Math.max(0, 1 - Math.max(m, c) * 1.8);
        const searchFade = Math.max(0, (m - 0.35) / 0.65);
        const collapseFade = Math.max(0, (c - 0.35) / 0.65);
        const collapsedBtnFade = Math.max(searchFade, collapseFade);
        const searchTriggerFade = Math.max(0, 1 - m * 1.8); // collapsed me bhi search gola dikhe/click ho

        tabsRow.style.opacity = tabFade;
        tabsRow.style.pointerEvents = tabFade > 0.5 ? 'auto' : 'none';
        tabsRow.style.transform = `scale(${0.9 + 0.1 * tabFade})`;

        collapsedBtn.style.opacity = collapsedBtnFade;
        /* DOCK RESTORE GLITCH FIX: fade khatam = layer poori gayab,
           Home icon ke peeche koi leftover layer/thumbnail nahi. */
        collapsedBtn.style.visibility = collapsedBtnFade > 0.02 ? 'visible' : 'hidden';
        collapsedBtn.style.pointerEvents = collapsedBtnFade > 0.5 ? 'auto' : 'none';
        collapsedBtn.style.transform = `scale(${0.65 + 0.35 * collapsedBtnFade})`;

        searchTrigger.style.opacity = searchTriggerFade;
        searchTrigger.style.pointerEvents = searchTriggerFade > 0.5 ? 'auto' : 'none';
        searchTrigger.style.transform = `scale(${0.7 + 0.3 * searchTriggerFade})`;

        searchForm.style.opacity = searchFade;
        searchForm.style.pointerEvents = searchFade > 0.5 ? 'auto' : 'none';
        searchForm.style.transform = `translate3d(${(1 - searchFade) * 10}px, 0, 0)`;

        /* SWITCH BUBBLE NO BOUNCE: critically-damped, overshoot zero —
           bubble dusre tab par jaake seedha rukta hai, aage-pichhe nahi. */
        const bubbleOmega = isDraggingPill ? AM_BUBBLE_OMEGA_DRAG : AM_BUBBLE_OMEGA;
        [pillSpring.x, pillSpring.vx] = stepBubbleNoBounce(pillSpring.x, pillSpring.vx, pillSpring.tx, bubbleOmega);
        [pillSpring.w, pillSpring.vw] = stepBubbleNoBounce(pillSpring.w, pillSpring.vw, pillSpring.tw, bubbleOmega);
        if (Math.abs(pillSpring.tx - pillSpring.x) < 0.05 && Math.abs(pillSpring.vx) < 0.05) { pillSpring.x = pillSpring.tx; pillSpring.vx = 0; }
        if (Math.abs(pillSpring.tw - pillSpring.w) < 0.05 && Math.abs(pillSpring.vw) < 0.05) { pillSpring.w = pillSpring.tw; pillSpring.vw = 0; }

        const stretch = Math.min(10, Math.abs(pillSpring.vx) * 0.45);
        const renderW = pillSpring.w + stretch;
        const renderX = pillSpring.x - stretch * 0.5;

        /* SWITCH BUBBLE TRANSIT: velocity + bachi hui doori se transit
           amount; drag me pakka bada/transparent. Attack tez, release
           dheere taaki blur settle par smooth wapas aaye, jump na ho. */
        const bubbleDist = Math.abs(pillSpring.tx - pillSpring.x);
        let bubbleRaw = Math.min(1, Math.abs(pillSpring.vx) / 16 + bubbleDist / 90);
        if (isDraggingPill) bubbleRaw = Math.max(bubbleRaw, 0.9);
        bubbleTransit += (bubbleRaw - bubbleTransit) * (bubbleRaw > bubbleTransit ? 0.5 : 0.16);
        if (bubbleTransit < 0.005 && bubbleRaw < 0.005) bubbleTransit = 0;
        const bubbleScaleX = 1 + (AM_BUBBLE_SCALE_X - 1) * bubbleTransit;
        const bubbleScaleY = 1 + (AM_BUBBLE_SCALE_Y - 1) * bubbleTransit;
        const bubbleW = renderW * bubbleScaleX;
        const bubbleX = renderX + renderW * 0.5 - bubbleW * 0.5;

        indicator.style.width = `${bubbleW}px`;
        indicator.style.opacity = tabFade * (1 - bubbleTransit * (1 - AM_BUBBLE_CSS_ALPHA));
        indicator.style.transformOrigin = 'center center';
        indicator.style.transform = `translate3d(${bubbleX}px, 0, 0) scale(1, ${bubbleScaleY})`;

        /* BAR STRETCH BOTH SIDES: one-side shift bilkul nahi — pura
           dock center origin se slight scaleX stretch, dono kinare
           ek saath bahar, transit khatam hote hi critically-damped
           original size (stepBubbleNoBounce — overshoot/bounce nahi).
           Sirf normal tab state me; search/collapsed morph ke saath
           nahi ladta. Mini player stable. */
        const barFactor = bubbleTransit * tabFade;
        [barSpring.s, barSpring.vs] = stepBubbleNoBounce(barSpring.s, barSpring.vs, (AM_BAR_SCALE_X - 1) * barFactor, AM_BAR_OMEGA);
        if (Math.abs(barSpring.s) < 0.0002 && barFactor < 0.005) { barSpring.s = 0; barSpring.vs = 0; }
        dock.style.transformOrigin = 'center center';
        dock.style.transform = barSpring.s
            ? `scaleX(${(1 + barSpring.s).toFixed(4)})`
            : '';

        /* BAR SHINE ON SWITCH: shine band bubble ke center ke saath
           chalta hai (switch ki direction me hi sweep), opacity
           transit ke saath badhti hai aur settle par zero — bar
           stretch ke saath halka shine, phir sab normal. Search gole
           par wahi band dock-coordinates me aata hai, isliye bubble
           Library ki taraf jaye to gole ke kinare par bhi halki
           chamak padti hai. Sirf overlay hai, shader untouched. */
        const shineOpacity = barFactor < 0.02 ? 0 : AM_BAR_SHINE_OPACITY * barFactor; // settle par pakka zero, loop rukne par halki chamak atki na rahe
        const shineCenterX = bubbleX + bubbleW * 0.5; // dock coords me bubble center
        const tabsShineW = leftW * 0.38;
        tabsShine.style.opacity = shineOpacity.toFixed(3);
        tabsShine.style.transform = `translate3d(${(shineCenterX - tabsShineW * 0.5).toFixed(1)}px, 0, 0) skewX(-12deg)`;
        const searchShineW = rightW * 0.38;
        searchShine.style.opacity = shineOpacity.toFixed(3);
        searchShine.style.transform = `translate3d(${(shineCenterX - (metrics.dockW - rightW) - searchShineW * 0.5).toFixed(1)}px, 0, 0) skewX(-12deg)`;

        const needsTexUpload = (uploadedVersion !== ambientVersion);

        if (gl) {
            if (needsTexUpload) {
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ambientCanvas);
                uploadedVersion = ambientVersion;
            }

            const w = glCanvas.width;
            const h = glCanvas.height;
            gl.viewport(0, 0, w, h);

            gl.uniform2f(uSize, w, h);
            /* BAR STRETCH BOTH SIDES: glass stretched bar ke neeche
               ka hi background sample kare (shader unchanged) */
            gl.uniform2f(uOrigin, (metrics.dockLeft - barSpring.s * metrics.dockW * 0.5) * dpr, metrics.dockTop * dpr);
            gl.uniform2f(uViewport, window.innerWidth * dpr, bufferHeightPx * dpr);

            gl.uniform1f(uScrollDelta, (currentScrollY - baseScrollY) * dpr);

            const halfH = 29 * dpr;
            gl.uniform4f(uLeftShell, (leftW * 0.5) * dpr, halfH, (leftW * 0.5) * dpr, halfH);
            gl.uniform4f(uRightShell, (metrics.dockW - rightW * 0.5) * dpr, halfH, (rightW * 0.5) * dpr, halfH);
            /* SWITCH BUBBLE TRANSIT: shader pill bhi CSS bubble ke saath
               bada hota hai, alpha halka (clear lens); settle par
               normal size + poora blur/alpha wapas. */
            gl.uniform4f(uPill, (bubbleX + bubbleW * 0.5) * dpr, halfH, (bubbleW * 0.5) * dpr, 25 * bubbleScaleY * dpr);
            gl.uniform1f(uPillAlpha, tabFade * (1 - bubbleTransit * (1 - AM_BUBBLE_SHADER_ALPHA)));

            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        const isSettled =
            !isDraggingPill &&
            !needsTexUpload &&
            Math.abs(morphSpring.v) < 0.001 &&
            Math.abs(morphSpring.target - morphSpring.t) < 0.001 &&
            Math.abs(collapseSpring.v) < 0.001 &&
            Math.abs(collapseSpring.target - collapseSpring.t) < 0.001 &&
            Math.abs(leftSpring.v) < 0.05 &&
            Math.abs(leftSpring.target - leftSpring.w) < 0.1 &&
            Math.abs(pillSpring.vx) < 0.05 &&
            Math.abs(pillSpring.tx - pillSpring.x) < 0.1 &&
            Math.abs(pillSpring.vw) < 0.05 &&
            Math.abs(pillSpring.tw - pillSpring.w) < 0.1 &&
            bubbleTransit < 0.01 && /* SWITCH BUBBLE TRANSIT: blur poora wapas aane tak loop jagta rahe */
            Math.abs(barSpring.s) < 0.0005; /* BAR STRETCH BOTH SIDES: bar original size par aane tak loop jagta rahe */

        if (isSettled) {
            isLoopActive = false;
            rafId = null;
        } else {
            rafId = requestAnimationFrame(animate);
        }
    }

    /* COLLAPSED DOCK ON SCROLL: sirf scroll DOWN par collapse. Restore
       gole click par YA page ke top par pahunchne par (SCROLL TOP
       RESTORE NORMAL, Vijay 2026-12-31) — scroll up beech me rukne par
       auto-expand NAHI, sirf top reach par NORMAL (mini upar, tab pill
       khula, search gola). Active screen/playlist ke scroll par hi,
       search tray/player/modal ke scroll par nahi. Bade jump
       (tab/playlist badalna) ko scroll-down nahi mante, par jump seedha
       top par aaye to NORMAL ho jayega. */
    let lastCollapseScrollY = getActiveScrollTop();
    let scrollDownAccum = 0;
    document.addEventListener('scroll', (e) => {
        const t = e.target;
        const inDockSurface = t === document || (t && t.closest &&
            t.closest('#home-screen, #playlist-screen, #library-screen, #home-saavn-pl-page'));
        const y = getActiveScrollTop();
        if (!inDockSurface || isSearchOpen) { lastCollapseScrollY = y; scrollDownAccum = 0; return; }
        /* SCROLL TOP RESTORE NORMAL: top reach = NORMAL, jump wala top bhi.
           setDockCollapsed(false) 900ms suppress bhi lagata hai taaki
           top par hi turant dobara collapse na ho. */
        if (dockCollapsed && y <= AM_TOP_RESTORE_Y) {
            lastCollapseScrollY = y;
            scrollDownAccum = 0;
            setDockCollapsed(false);
            return;
        }
        const dy = y - lastCollapseScrollY;
        lastCollapseScrollY = y;
        if (Math.abs(dy) > 300) { scrollDownAccum = 0; return; }
        if (dy > 0) scrollDownAccum += dy;
        else if (dy < -2) scrollDownAccum = 0;
        if (!dockCollapsed && !isDraggingPill &&
            performance.now() > suppressCollapseUntil &&
            y > AM_COLLAPSE_MIN_Y && scrollDownAccum > AM_COLLAPSE_SCROLL_PX) {
            scrollDownAccum = 0;
            setDockCollapsed(true);
        }
    }, { passive: true, capture: true });

    // Wake dock on any interaction or scroll
    document.addEventListener('scroll', wakeDock, { passive: true, capture: true });
    dock.addEventListener('touchstart', wakeDock, { passive: true });
    dock.addEventListener('touchmove', wakeDock, { passive: true });
    dock.addEventListener('click', wakeDock);
    window.addEventListener('resize', wakeDock);

    wakeDock();
})();

function extractYtCanvasId(url) {
    if (!url) return '';
    const match = url.match(/(?:shorts\/|youtu\.be\/|v=|embed\/)([A-Za-z0-9_-]{11})/);
    return match ? match[1] : (url.trim().length === 11 ? url.trim() : '');
}


/* ============================================================================
    HYBRID CANVAS ENGINE (CLOUDINARY + CACHE API + CLOUDFLARE KV SYNC)
   ============================================================================ */

let canvasVault = JSON.parse(localStorage.getItem('am_canvas_vault_v1') || '{}');

// 1. Helper: Song ke liye unique vault key (Cloudflare sync ke liye)
function getCanvasVaultKey(song) {
    if (!song) return '';
    if (song.cloudId) return `cloud:${song.cloudId}`;
    if (song.driveId) return `drive:${song.driveId}`;
    if (song.saavnId) return `saavn:${song.saavnId}`;
    return `name:${(song.name || '').toLowerCase().trim()}__${(song.artist || '').toLowerCase().trim()}`;
}

// 2. Helper: YouTube ID Extractor
function extractYtCanvasId(url) {
    if (!url) return '';
    const match = url.match(/(?:shorts\/|youtu\.be\/|v=|embed\/)([A-Za-z0-9_-]{11})/);
    return match ? match[1] : (url.trim().length === 11 ? url.trim() : '');
}

// 3. Helper: Cloudinary Embed Link -> Optimized Raw .mp4 Auto-Converter
function normalizeCanvasUrl(raw) {
    let url = (raw || '').trim().replace(/^["']|["']$/g, '');
    if (!url) return '';

    if (url.includes('player.cloudinary.com/embed')) {
        try {
            const u = new URL(url);
            const cloud = u.searchParams.get('cloud_name') || 'dh7lsxevl';
            const pubId = u.searchParams.get('public_id');
            if (pubId) {
                return `https://res.cloudinary.com/${cloud}/video/upload/q_auto:good,w_720,ac_none,vc_auto/${pubId}.mp4`;
            }
        } catch (e) {}
    }

    if (url.includes('res.cloudinary.com') && url.includes('/video/upload/')) {
        if (!url.includes('ac_none') && !url.includes('q_auto')) {
            return url.replace('/video/upload/', '/video/upload/q_auto:good,w_720,ac_none,vc_auto/');
        }
    }

    return url;
}

// 4. Cloudflare KV Push & Pull (Existing VAULT_URL use karta hai)
async function pushCanvasVaultToCloud() {
    localStorage.setItem('am_canvas_vault_v1', JSON.stringify(canvasVault));
    try {
        await fetch(VAULT_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ canvasVault })
        });
        console.log("☁️ Canvas Vault Synced to Cloudflare!");
    } catch (e) {
        console.warn("Canvas Vault push skipped:", e);
    }
}

async function pullCanvasVaultFromCloud() {
    try {
        const res = await fetch(`${VAULT_URL}?t=${Date.now()}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.canvasVault && typeof data.canvasVault === 'object') {
            canvasVault = { ...data.canvasVault, ...canvasVault };
            localStorage.setItem('am_canvas_vault_v1', JSON.stringify(canvasVault));
            console.log(`✅ Synced ${Object.keys(canvasVault).length} canvas videos from Cloudflare!`);
        }
    } catch (e) {
        console.warn("Canvas Vault pull failed:", e);
    }
}

// App load hote hi Cloudflare se Canvas links uthao
window.addEventListener('load', () => {
    pullCanvasVaultFromCloud();
});

// 5. Offline Cache API Engine (Zero Data & Instant Loop)
async function getCachedCanvasBlobUrl(mp4Url) {
    const optimizedUrl = normalizeCanvasUrl(mp4Url);
    if (!('caches' in window)) return optimizedUrl;

    try {
        const cache = await caches.open('canvas-video-cache-v1');
        const cached = await cache.match(optimizedUrl);
        if (cached) {
            const blob = await cached.blob();
            return URL.createObjectURL(blob); // Instant offline playback (0 KB data)
        }
        const res = await fetch(optimizedUrl);
        if (res.ok) {
            await cache.put(optimizedUrl, res.clone());
            const blob = await res.blob();
            return URL.createObjectURL(blob);
        }
    } catch (e) {
        console.warn('Canvas cache fallback:', e);
    }
    return optimizedUrl;
}

// 6. Main Canvas Player Updater (Cached MP4 + YT Fallback)
async function updateYtCanvas(song) {
    const frame = document.getElementById('canvas-yt-frame');
    const video = document.getElementById('canvas-mp4-video');
    const scrim = document.getElementById('canvas-bg-scrim');
    const pScreen = document.getElementById('player-screen');
    if (!scrim || !pScreen) return;

    const vaultKey = getCanvasVaultKey(song);
    const rawCanvas = ((song && song.ytCanvasId) || (vaultKey && canvasVault[vaultKey]) || '').trim();
    const cleanedCanvas = normalizeCanvasUrl(rawCanvas);
    const isMp4 = /^https?:\/\//i.test(cleanedCanvas) && (
        cleanedCanvas.toLowerCase().includes('.mp4') ||
        cleanedCanvas.toLowerCase().includes('.mov') ||
        cleanedCanvas.toLowerCase().includes('.webm') ||
        cleanedCanvas.toLowerCase().includes('res.cloudinary.com')
    );

    // A. CLOUDINARY / DIRECT MP4 (Cached & Seamless Loop)
    if (isMp4 && video) {
        if (frame) {
            frame.src = '';
            frame.dataset.currentId = '';
            frame.classList.remove('active');
        }
        if (video.dataset.currentUrl !== cleanedCanvas) {
            video.dataset.currentUrl = cleanedCanvas;
            const playUrl = await getCachedCanvasBlobUrl(cleanedCanvas);
            if (video.dataset.currentUrl === cleanedCanvas) {
                video.src = playUrl;
                video.play().catch(() => {});
            }
        }
        video.classList.add('active');
        scrim.classList.add('active');
        pScreen.classList.add('has-canvas');
        return;
    }

    // B. YOUTUBE SHORT FALLBACK
    if (video) {
        video.pause();
        video.removeAttribute('src');
        video.load();
        video.dataset.currentUrl = '';
        video.classList.remove('active');
    }

    const ytId = cleanedCanvas ? extractYtCanvasId(cleanedCanvas) : '';
    if (ytId && frame) {
        const origin = (location.origin && location.origin !== 'null')
            ? `&origin=${encodeURIComponent(location.origin)}`
            : '';
        const targetSrc = `https://www.youtube.com/embed/${ytId}?autoplay=1&mute=1&loop=1&playlist=${ytId}&controls=0&playsinline=1&rel=0&modestbranding=1${origin}`;

        if (frame.dataset.currentId !== ytId) {
            frame.src = targetSrc;
            frame.dataset.currentId = ytId;
        }
        frame.classList.add('active');
        scrim.classList.add('active');
        pScreen.classList.add('has-canvas');
    } else {
        if (frame) {
            frame.src = '';
            frame.dataset.currentId = '';
            frame.classList.remove('active');
        }
        scrim.classList.remove('active');
        pScreen.classList.remove('has-canvas');
    }
}

// 7. Set / Remove Video Canvas (Saves Locally + Cloudflare KV)
// Note: prompt() iOS preview/webview me block ho jata hai, isliye apna in-app popup
function setSongYtCanvas() {
    const menu = document.getElementById('song-options-menu');
    if (menu) menu.style.display = 'none';

    let targetIdx = (window.__menuTriggerLayer === 'player' && typeof ensureCurrentSongMenuIndex === 'function')
        ? ensureCurrentSongMenuIndex()
        : ((selectedMenuIndex !== null && selectedMenuIndex !== undefined) ? selectedMenuIndex : currentIndex);
    const song = playlist[targetIdx];
    if (!song) {
        showTempMessage('Koi gaana selected nahi hai!');
        return;
    }

    const vaultKey = getCanvasVaultKey(song);
    const existing = song.ytCanvasId || (vaultKey && canvasVault[vaultKey]) || '';

    let modal = document.getElementById('canvas-link-modal');
    if (modal) modal.remove();
    modal = document.createElement('div');
    modal.id = 'canvas-link-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);display:flex;align-items:center;justify-content:center;padding:22px;box-sizing:border-box;';
    if (typeof applyPopupLayer === 'function') applyPopupLayer(modal, window.__menuTriggerLayer || 'player', 2);
    else modal.style.zIndex = '2147483647';

    const card = document.createElement('div');
    card.style.cssText = 'width:100%;max-width:360px;background:rgba(34,34,38,0.97);border:0.5px solid rgba(255,255,255,0.16);border-radius:20px;padding:20px;box-sizing:border-box;color:#fff;font-family:inherit;';

    const title = document.createElement('div');
    title.textContent = 'Set Video Canvas';
    title.style.cssText = 'font-size:17px;font-weight:700;margin-bottom:6px;';

    const sub = document.createElement('div');
    sub.textContent = song.name + ' — Cloudinary .mp4 / Embed link ya YouTube Short link paste karo. Khali chhodo to canvas hat jayega.';
    sub.style.cssText = 'font-size:13px;color:rgba(255,255,255,0.65);line-height:1.4;margin-bottom:14px;';

    const input = document.createElement('input');
    input.type = 'url';
    input.placeholder = 'https://...';
    input.value = existing;
    input.style.cssText = 'width:100%;box-sizing:border-box;background:rgba(255,255,255,0.10);border:0.5px solid rgba(255,255,255,0.20);border-radius:12px;padding:12px;color:#fff;font-size:14px;outline:none;margin-bottom:16px;';

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;';

    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = 'Cancel';
    cancelBtn.style.cssText = 'flex:1;height:42px;border:none;border-radius:12px;background:rgba(255,255,255,0.12);color:#fff;font-size:15px;font-weight:600;cursor:pointer;';
    cancelBtn.onclick = () => modal.remove();

    const saveBtn = document.createElement('button');
    saveBtn.textContent = 'Save';
    saveBtn.style.cssText = 'flex:1;height:42px;border:none;border-radius:12px;background:#fa2d48;color:#fff;font-size:15px;font-weight:700;cursor:pointer;';
    saveBtn.onclick = () => {
        const cleaned = normalizeCanvasUrl(input.value);
        const isMp4 = /^https?:\/\//i.test(cleaned) && (
            cleaned.toLowerCase().includes('.mp4') ||
            cleaned.toLowerCase().includes('.mov') ||
            cleaned.toLowerCase().includes('.webm') ||
            cleaned.toLowerCase().includes('res.cloudinary.com')
        );
        const ytId = extractYtCanvasId(cleaned);
        if (cleaned && !isMp4 && !ytId) {
            showTempMessage('Link accept nahi hua, sahi link paste karo');
            return;
        }
        const finalVal = isMp4 ? cleaned : (ytId || '');
        song.ytCanvasId = finalVal;
        if (vaultKey) {
            if (finalVal) canvasVault[vaultKey] = finalVal;
            else delete canvasVault[vaultKey];
            pushCanvasVaultToCloud();
        }
        if (typeof savePlaylistToDisk === 'function') savePlaylistToDisk();
        updateYtCanvas(song);
        modal.remove();
        showTempMessage(finalVal ? 'Video Canvas Saved & Synced!' : 'Video Canvas Removed');
    };

    row.appendChild(cancelBtn);
    row.appendChild(saveBtn);
    card.appendChild(title);
    card.appendChild(sub);
    card.appendChild(input);
    card.appendChild(row);
    modal.appendChild(card);
    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    document.body.appendChild(modal);
    input.onkeydown = (e) => { if (e.key === 'Enter') saveBtn.onclick(); if (e.key === 'Escape') modal.remove(); };
    setTimeout(() => input.focus(), 60);
}

// 8. Player Top-Right 3-Dots Menu Toggle
function ensureCurrentSongMenuIndex() {
    const song = (typeof getCurrentlyPlayingSong === 'function') ? getCurrentlyPlayingSong() : playlist[currentIndex];
    if (!song) return null;
    let idx = playlist.indexOf(song);
    if (idx === -1) {
        idx = playlist.findIndex(p => p && ((p.url && song.url && p.url === song.url) ||
            (p.saavnId && song.saavnId && p.saavnId === song.saavnId) ||
            (p.name && song.name && p.name.toLowerCase() === song.name.toLowerCase() &&
             (p.artist || '').toLowerCase() === (song.artist || '').toLowerCase())));
    }
    if (idx === -1) {
        // Bahar se chal raha gaana (JioSaavn/search) — Download/Add to Playlist ke liye library me rakho
        playlist.push(song);
        idx = playlist.length - 1;
        if (typeof savePlaylistToDisk === 'function') savePlaylistToDisk();
        if (typeof renderPlaylist === 'function') renderPlaylist();
    }
    selectedMenuIndex = idx;
    currentMenuIndex = idx;
    return idx;
}

function toggleMenu(e) {
    if (e) e.stopPropagation();
    const menu = document.getElementById('song-options-menu');
    if (!menu) return;

    const isOpen = menu.style.display === 'block';
    if (isOpen) {
        menu.style.display = 'none';
        return;
    }

    // Chal rahe gaane ko hi menu ka target banao (Download/Add to Playlist isi par kaam karein)
    window.__menuTriggerLayer = 'player';
    ensureCurrentSongMenuIndex();

    menu.innerHTML = `
        <div class="menu-item" onclick="handleMenuAddPlaylist(null, 'player')">
            <i class="fas fa-plus"></i> Add to Playlist
        </div>
        <div id="download-toggle-btn" class="menu-item" onclick="handleDownload()">
            <i class="fas fa-arrow-down"></i> Download
        </div>
        <div class="menu-item" onclick="handleMenuChangeCover()">
            <i class="fas fa-image"></i> Change Cover
        </div>
        <div class="menu-item" onclick="setSongYtCanvas()">
            <i class="fas fa-film"></i> Set Video Canvas
        </div>
        <div class="menu-item" onclick="handleDeleteSong()" style="color: #ff3b30; border-top: 1px solid rgba(255,255,255,0.1);">
            <i class="fas fa-trash-alt"></i> Delete from Library
        </div>
    `;
    menu.style.display = 'block';
    menu.style.position = 'fixed';
    menu.style.top = '65px';
    menu.style.right = '18px';
    menu.style.left = 'auto';
    applyPopupLayer(menu, 'player', -1);
}

/* =================  SMART LIBRARY + BUTTON SYSTEM ================= */
function getCurrentlyPlayingSong() {
    return window.__tempPlayingSong || playlist[currentIndex] || null;
}

function isSongInLibrary(song) {
    if (!song) return false;
    const key = getSongKey(song);
    const inPlaylist = playlist.some(p => p && (
        (p.url && song.url && p.url === song.url) ||
        (p.driveId && song.driveId && p.driveId === song.driveId) ||
        (p.name && song.name && p.name.toLowerCase() === song.name.toLowerCase() &&
         (p.artist || '').toLowerCase() === (song.artist || '').toLowerCase())
    ));
    const inUserLib = Array.isArray(userLibrary.songs) && userLibrary.songs.includes(key);
    return inPlaylist || inUserLib;
}

function updatePlayerPlusButton(song = null, animate = false) {
    const btn = document.getElementById('like-btn');
    if (!btn) return;

    const target = song || getCurrentlyPlayingSong();
    const saved = isSongInLibrary(target);

    if (saved) {
        btn.classList.remove('fa-plus-circle');
        btn.classList.add('fa-check-circle', 'in-library');
    } else {
        btn.classList.remove('fa-check-circle', 'in-library');
        btn.classList.add('fa-plus-circle');
    }

    if (animate) {
        btn.classList.remove('tick-pop');
        void btn.offsetWidth; // Force reflow so animation replays cleanly
        btn.classList.add('tick-pop');
    }
}

function toggleCurrentSongInLibrary() {
    const song = getCurrentlyPlayingSong();
    if (!song) return;

    const key = getSongKey(song);
    const alreadyInLib = isSongInLibrary(song);

    if (alreadyInLib) {
        const idxInPlaylist = playlist.findIndex(p => p && (
            (p.url && song.url && p.url === song.url) ||
            (p.driveId && song.driveId && p.driveId === song.driveId) ||
            (p.name && song.name && p.name.toLowerCase() === song.name.toLowerCase() &&
             (p.artist || '').toLowerCase() === (song.artist || '').toLowerCase())
        ));

        if (idxInPlaylist !== -1) {
            const removed = playlist.splice(idxInPlaylist, 1)[0];
            window.__tempPlayingSong = removed || song;
            if (currentIndex >= playlist.length) {
                currentIndex = Math.max(0, playlist.length - 1);
            }
        }

        if (Array.isArray(userLibrary.songs)) {
            userLibrary.songs = userLibrary.songs.filter(k => k !== key && k !== idxInPlaylist);
        }
        amUnmarkRecentlyAdded(song); /* RECENTLY ADDED SONGS */

        savePlaylistToDisk();
        saveLibraryToDisk();
        renderPlaylist();
        if (typeof renderHomeScreen === 'function') renderHomeScreen();

        updatePlayerPlusButton(song, true);
        showTempMessage('Removed from library');
        return;
    }

    amClearTombstoneForSong(song); /* NONCLOUD: explicit add */
    amMarkRecentlyAdded(song); /* RECENTLY ADDED SONGS: JioSaavn add = Recently Added */
    playlist.unshift(song);
    if (!Array.isArray(userLibrary.songs)) userLibrary.songs = [];
    if (key && !userLibrary.songs.includes(key)) {
        userLibrary.songs.unshift(key);
    }

    window.__tempPlayingSong = null;
    currentIndex = 0;

    savePlaylistToDisk();
    saveLibraryToDisk();
    renderPlaylist();
    if (typeof renderHomeScreen === 'function') renderHomeScreen();

if (navigator.vibrate) navigator.vibrate(15);

    updatePlayerPlusButton(song, true);
    showTempMessage('Added to library');
}

/* =================  ALL-IN-ONE ARTIST PROFILE & PICKER ================= */
function closeArtistProfile() {
    const overlay = document.getElementById('artist-profile-overlay');
    if (!overlay) return;
    overlay.style.transform = 'translateY(100%)';
    setTimeout(() => overlay.remove(), 340);
}

function parseArtistList(rawArtistName) {
    if (!rawArtistName) return [];
    const seen = new Set();
    return rawArtistName
        .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\bx\b/i)
        .map(name => name.trim())
        .filter(name => {
            if (!name || name.length < 2) return false;
            if (/cloud\s*source|unknown|local\s*storage|google\s*drive|ready to play/i.test(name)) return false;
            const low = name.toLowerCase();
            if (seen.has(low)) return false;
            seen.add(low);
            return true;
        });
}

function showArtistPickerPopup(artists) {
    const old = document.getElementById('artist-picker-overlay');
    if (old) old.remove();

    // Invisible click-outside catcher (NO blur, NO dark background!)
    const overlay = document.createElement('div');
    overlay.id = 'artist-picker-overlay';
    overlay.style.cssText = `
        position: fixed;
        inset: 0;
        z-index: 2147482999;
        background: transparent;
    `;

    // Find artist text position so the popup floats right next to it
    const anchor = document.getElementById('player-artist');
    const rect = anchor ? anchor.getBoundingClientRect() : null;

    const card = document.createElement('div');
    card.style.cssText = `
        position: fixed;
        min-width: 195px;
        max-width: 240px;
        left: ${rect ? Math.max(14, Math.min(rect.left, window.innerWidth - 220)) : (window.innerWidth / 2 - 110)}px;
        ${rect && rect.top > 240
            ? `bottom: ${window.innerHeight - rect.top + 10}px; transform-origin: left bottom;`
            : `top: ${rect ? rect.bottom + 10 : window.innerHeight / 2 - 80}px; transform-origin: left top;`
        }
        background: rgba(255, 255, 255, 0.01);
        backdrop-filter: blur(08px) saturate(210%);
        -webkit-backdrop-filter: blur(28px) saturate(210%);
        border: 0.5px solid rgba(255, 255, 255, 0.35);
        border-radius: 24px;
        box-shadow:
            0 18px 42px rgba(0, 0, 0, 0.45),
            inset 0 1px 0 rgba(255, 255, 255, 0.42),
            inset 0 -1px 0 rgba(255, 255, 255, 0.08);
        overflow: hidden;
        opacity: 0;
        transform: scale(0.86);
        transition: opacity 0.18s ease, transform 0.24s cubic-bezier(0.22, 1.3, 0.36, 1);
    `;

    const header = document.createElement('div');
    header.style.cssText = `
        padding: 9px 14px 7px;
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.4px;
        color: rgba(255, 255, 255, 0.65);
        border-bottom: 0.5px solid rgba(255, 255, 255, 0.16);
    `;
    header.textContent = 'Select Artist';
    card.appendChild(header);

    artists.forEach((artistName, idx) => {
        const row = document.createElement('div');
        row.style.cssText = `
            padding: 11px 14px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            color: #fff;
            font-size: 14.5px;
            font-weight: 600;
            cursor: pointer;
            text-shadow: 0 1px 2px rgba(0,0,0,0.35);
            border-bottom: ${idx < artists.length - 1 ? '0.5px solid rgba(255,255,255,0.14)' : 'none'};
            transition: background 0.15s ease;
        `;
        row.innerHTML = `
            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${artistName}</span>
            <i class="fas fa-chevron-right" style="font-size:11px;color:rgba(255,255,255,0.65);margin-left:12px;"></i>
        `;
        row.onmouseenter = () => row.style.background = 'rgba(255,255,255,0.12)';
        row.onmouseleave = () => row.style.background = 'transparent';
        row.onclick = (e) => {
            e.stopPropagation();
            overlay.remove();
            launchArtistOverlay(artistName);
        };
        card.appendChild(row);
    });

    // Bahar kahin bhi tap karne par band ho jayega
    overlay.onclick = () => overlay.remove();
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    requestAnimationFrame(() => {
        card.style.opacity = '1';
        card.style.transform = 'scale(1)';
    });
}


function launchArtistOverlay(artistName, artistId) {
    closeArtistProfile();
    console.log("Opening artist profile:", artistName);

    const overlay = document.createElement('div');
    overlay.id = 'artist-profile-overlay';
    overlay.style.cssText = `
        position: fixed; inset: 0; z-index: 2147483000;
        background: #000; transform: translateY(100%);
        transition: transform 0.36s cubic-bezier(0.22, 1, 0.36, 1);
    `;

    const iframe = document.createElement('iframe');
    iframe.id = 'artist-profile-iframe';
    // OTA LIVE UPDATE: cached artist.html ho to wahi, warna bundled file
    var __otaArtist = null;
    try { var __b = JSON.parse(localStorage.getItem('am_ota_bundle_v1') || 'null'); if (__b && __b.files) __otaArtist = __b.files['artist.html']; } catch (e) {}
    if (__otaArtist && window.__amOtaAppliedCommit) {
        var __q = '?artist=' + encodeURIComponent(artistName) + (artistId ? '&id=' + encodeURIComponent(artistId) : '') + '&embedded=1';
        iframe.srcdoc = __otaArtist.replace(/<head>/i, '<head><script>window.__VIRTUAL_SEARCH=' + JSON.stringify(__q) + ';<\/script>');
    } else {
        iframe.src = `./artist.html?artist=${encodeURIComponent(artistName)}${artistId ? '&id=' + encodeURIComponent(artistId) : ''}&embedded=1`;
    }
    iframe.style.cssText = 'width:100%;height:100%;border:none;background:#000;';
    overlay.appendChild(iframe);


    document.body.appendChild(overlay);
    requestAnimationFrame(() => {
        overlay.style.transform = 'translateY(0)';
    });
}

function openArtistProfile(rawArtistName) {
    const artists = parseArtistList(rawArtistName);
    console.log("Artist tapped:", rawArtistName, "-> parsed:", artists);

    if (artists.length === 0) {
        if (typeof showTempMessage === 'function') showTempMessage('Artist profile not available');
        return;
    }
    if (artists.length === 1) {
        launchArtistOverlay(artists[0]);
        return;
    }
    showArtistPickerPopup(artists);
}

// Event delegation: Hamesha kaam karega chahe DOM refresh ho ya song change ho
document.addEventListener('click', (e) => {
    const artistEl = e.target.closest('#player-artist');
    if (!artistEl) return;
    e.stopPropagation();
    const name = artistEl.innerText.trim();
    if (name) openArtistProfile(name);
});

// Listen for Back & Play messages from artist.html
window.addEventListener('message', (e) => {
    if (!e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'CLOSE_ARTIST_PROFILE') {
        closeArtistProfile();
    }

    if (e.data.type === 'GO_HOME_FROM_ARTIST') {
        closeArtistProfile();
        if (typeof switchTab === 'function') switchTab('home');
        return;
    }
    if (e.data.type === 'ARTIST_TOGGLE_PLAY') {
        if (window.__amSound && window.__amSound.ensureAudible) window.__amSound.ensureAudible();
        if (typeof togglePlay === 'function') togglePlay();
        else if (typeof audio !== 'undefined') audio.paused ? audio.play() : audio.pause();
        setTimeout(syncStateToArtistIframe, 80);
        return;
    }
    if (e.data.type === 'ARTIST_NEXT_SONG') {
        if (typeof window.nextSong === 'function') window.nextSong();
        setTimeout(syncStateToArtistIframe, 180);
        return;
    }

    if (e.data.type === 'PLAY_ARTIST_SONG' && e.data.song) {
        const s = e.data.song;
        const normalizeSong = (item) => ({
            name: item.name,
            artist: item.artist,
            url: String(item.url || '').replace(/^http:\/\//i, 'https://'),
            img: item.img || (typeof defaultImg !== 'undefined' ? defaultImg : ''),
            isHybrid: true,
            hybridSource: 'JioSaavn 320k',
            saavnId: item.id || item.saavnId || ''
        });
        const songObj = normalizeSong(s);
        const reply = (type) => {
            try { e.source && e.source.postMessage({ type, song: songObj }, '*'); } catch (err) {}
        };
        if (!songObj.url) { reply('ARTIST_PLAYBACK_FAILED'); return; }

        if (Array.isArray(e.data.queue) && e.data.queue.length > 0) {
            window._activeArtistQueue = e.data.queue.map(normalizeSong).filter(x => x.url);
            window._activeArtistName = e.data.artistName || String(s.artist || '').split(',')[0].trim();
            window._activeArtistQueueIdx = window._activeArtistQueue.findIndex(x => x.url === songObj.url);
            if (window._activeArtistQueueIdx === -1) window._activeArtistQueueIdx = 0;
            playerQueueMode = 'artist';
            localStorage.setItem('player_queue_mode', 'artist');
            if (typeof updatePlayerModeButtonUI === 'function' && typeof findPlayerModeButton === 'function') {
                updatePlayerModeButtonUI(findPlayerModeButton());
            }
        }

        /* ARTIST PROFILE SOUND FIX: tap iframe me hota hai, parent ko
           direct user-gesture nahi milta. Isliye Sound Engine context
           explicitly resume/bypass karo, volume/mute pakka karo, aur
           play() ka result iframe ko batao — silent animation nahi. */
        if (typeof audio !== 'undefined' && audio) {
            audio.muted = false;
            if (!audio.volume) audio.volume = 1;
        }
        const soundReady = (window.__amSound && window.__amSound.ensureAudible)
            ? window.__amSound.ensureAudible() : Promise.resolve(true);
        Promise.resolve(soundReady).finally(() => {
            if (typeof playSelectedCloudSong === 'function') {
                // Artist page par hi raho; full player peeche maximize nahi
                playSelectedCloudSong(songObj, { noMaximize: true });
            }
            if (typeof renderAppleQueueDrawer === 'function') renderAppleQueueDrawer();

            let settled = false;
            const checkAudible = (attempt) => {
                if (settled) return;
                const native = typeof getNativeAudio === 'function' && getNativeAudio();
                const audibleGraph = !window.__amSound || !window.__amSound.isAudible || window.__amSound.isAudible();
                const playing = native ? !!isNativePlaying
                    : (typeof audio !== 'undefined' && audio && !audio.paused && !audio.ended && audibleGraph);
                if (playing) {
                    settled = true;
                    if (window.__amUnlockMiniPlayer) window.__amUnlockMiniPlayer();
                    reply('ARTIST_PLAYBACK_OK');
                    syncStateToArtistIframe();
                    return;
                }
                // loadSong cache-check ke baad src lagata hai; kuch retries do
                if (attempt < 6) {
                    if (typeof audio !== 'undefined' && audio && audio.src && audio.paused && !native) {
                        if (window.__amSound && window.__amSound.ensureAudible) window.__amSound.ensureAudible();
                        audio.play().catch(() => {});
                    }
                    setTimeout(() => checkAudible(attempt + 1), 350);
                } else {
                    settled = true;
                    console.warn('ARTIST PROFILE SOUND FIX: parent playback not audible, iframe fallback');
                    reply('ARTIST_PLAYBACK_FAILED');
                }
            };
            setTimeout(() => checkAudible(0), 250);
            setTimeout(syncStateToArtistIframe, 120);
        });
    }
});

function syncStateToArtistIframe() {
    const iframe = document.getElementById('artist-profile-iframe');
    if (!iframe || !iframe.contentWindow) return;
    const curr = typeof getCurrentlyPlayingSong === 'function' ? getCurrentlyPlayingSong() : null;
    const audibleGraph = !window.__amSound || !window.__amSound.isAudible || window.__amSound.isAudible();
    const isPlaying = typeof audio !== 'undefined' ? (!audio.paused && audibleGraph) : false;
    iframe.contentWindow.postMessage({
        type: 'SYNC_PLAYER_STATE',
        song: curr ? { name: curr.name, artist: curr.artist, url: curr.url, img: curr.img } : null,
        isPlaying,
        miniUnlocked: !!window.__amMiniUnlocked
    }, '*');
}
setInterval(syncStateToArtistIframe, 1000);

// --- 10-10 Audio Mix Settings & Native Bridge Control ---
let isAudioMixEnabled = true; // true = 10s fade + 10s start offset
const MIX_FADE_SECONDS = 10.0;
const MIX_START_OFFSET = 10.0;
let isNativePlaying = false;

function toggleAudioMixSetting() {
    isAudioMixEnabled = !isAudioMixEnabled;
    const btn = document.getElementById('mixToggleBtn');
    if (btn) {
        btn.textContent = isAudioMixEnabled ? 'Mix: ON (10s)' : 'Mix: OFF';
        btn.classList.toggle('active', isAudioMixEnabled);
    }
}

// --- Helper: seconds ko 0:00 format mein badalne ke liye ---
function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
}

// --- Native bridge listeners (auto-next + live seek bar + live time) ---

let _ignoreTimeUpdateUntil = 0;
let _autoCutFiredForUrl = '';
let _lastAutoMixAt = 0; // Cooldown lock: double trigger ko rokne ke liye

function triggerAutoMixNext() {
    const now = Date.now();
    // Agar pichle 4 second ke andar pehle hi auto-next trigger ho chuka hai toh ignore karo
    if (now - _lastAutoMixAt < 4000) return;
    _lastAutoMixAt = now;

    if (typeof nextSong === 'function') nextSong();
}

function setupNativeAudioListeners() {
    const plugin = (typeof getNativeAudio === 'function' ? getNativeAudio() : null)
        || (window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins.AudioBridge : null);

    if (!plugin || window._nativeListenersReady) return;
    window._nativeListenersReady = true;

    // 1. Auto-Next: Swift ke events (ab cooldown lock ke saath!)
    plugin.addListener('autoMixTrigger', () => {
        triggerAutoMixNext();
    });
    plugin.addListener('trackEnded', () => {
        triggerAutoMixNext();
    });

    // 2. Live Seek Bar + Live Time (fallback auto-next ab sirf tab chalega jab Swift miss kare)
    plugin.addListener('timeUpdate', (data) => {
        const current = Number(data.currentTime) || 0;
        const duration = Number(data.duration) || 0;

        const bar = document.getElementById('seek-bar');
        const curEl = document.getElementById('current');
        const durEl = document.getElementById('duration');

        if (durEl && duration > 0) durEl.textContent = formatTime(duration);
        if (curEl) curEl.textContent = formatTime(current);

        // Drag karte waqt ya seek ke baad bar ko mat chhedo
        if (bar && !bar._isDragging && Date.now() >= _ignoreTimeUpdateUntil && duration > 0) {
            bar.max = duration;
            bar.value = current;
        }

        // JS Fallback: 10s ki jagah 9.2s par rakha hai taaki pehle Swift ko 0.8s ka clean chance mile
        const activeSong = typeof getCurrentlyPlayingSong === 'function' ? getCurrentlyPlayingSong() : null;
        const url = activeSong ? activeSong.url : '';
        if (isAudioMixEnabled && duration > 35 && (duration - current) <= 20.0 && _autoCutFiredForUrl !== url) {

            _autoCutFiredForUrl = url;
            triggerAutoMixNext();
        }
    });
}


// --- Drag Bar (Seek) Function with Auto-Unlock ---
let _seekUnlockTimer = null;
(function(){
  var bar = document.getElementById('seek-bar');
  if (bar) {
    // Player swipe-down listener ko touch churaane se roko (Gemini wala hissa)
    ['touchstart','touchmove','touchend','pointerdown','pointermove'].forEach(function(evt){
      bar.addEventListener(evt, function(e){ e.stopPropagation(); }, {passive: false});
    });
  }
})();

function seekToTime(seconds) {
    const t = Number(seconds);
    if (isNaN(t)) return;
    _ignoreTimeUpdateUntil = Date.now() + 1200;
    window._ignoreTimeUpdateUntil = _ignoreTimeUpdateUntil;

    const bar = document.getElementById('seek-bar');
    if (bar) {
        bar.value = t;
        // Agar iOS par touchend miss ho jaye toh 1.2s baad khud unlock kar do
        clearTimeout(_seekUnlockTimer);
        _seekUnlockTimer = setTimeout(() => {
            bar._isDragging = false;
        }, 1200);
    }

    const curEl = document.getElementById('current');
    if (curEl) curEl.textContent = formatTime(t);

    const plugin = getNativeAudio();
    if (plugin) {
        plugin.seek({ time: t });
    } else if (typeof audio !== 'undefined' && audio) {
        try { audio.currentTime = t; } catch(e) {}
    }
}

// Global touch/pointer release listener (ungli kahin bhi uthao, bar unlock hoga)
['touchend', 'touchcancel', 'pointerup', 'pointercancel', 'mouseup'].forEach((evt) => {
    window.addEventListener(evt, () => {
        const bar = document.getElementById('seek-bar');
        if (bar) bar._isDragging = false;
    }, { passive: true });
});


setupNativeAudioListeners();
window.addEventListener('load', setupNativeAudioListeners);

// ============================================================
// MIXING WORD + 3-DOTS TOGGLE + CONDITIONAL 0:00 / 0:10 MIX
// ============================================================
window._isAutoMixTransition = false;
let _mixingOffTimer = null;

// 1. White MIXING word dikhane / chhupane ka helper
function setMixingWordVisible(isOn) {
    let el = document.getElementById('am-mixing-word');
    if (!el) {
        const pScreen = document.getElementById('player-screen') || document.body;
        el = document.createElement('div');
        el.id = 'am-mixing-word';
        el.className = 'mixing-word-overlay';
        el.textContent = 'MIXING';
        pScreen.appendChild(el);
    }
    el.classList.toggle('active', isOn);
}

// 2. 3-Dots Menu ke andar "Audio Mix: ON/OFF" toggle auto-inject
const _origToggleMenu = window.toggleMenu;
window.toggleMenu = function (e) {
    if (typeof _origToggleMenu === 'function') _origToggleMenu(e);

    const menu = document.getElementById('song-options-menu');
    if (!menu || menu.style.display !== 'block') return;

    let mixItem = document.getElementById('menu-mixing-toggle-item');
    if (!mixItem) {
        mixItem = document.createElement('div');
        mixItem.id = 'menu-mixing-toggle-item';
        mixItem.className = 'menu-item';
        mixItem.style.cssText = 'border-top: 1px solid rgba(255,255,255,0.12); margin-top: 4px; padding-top: 10px;';
        mixItem.onclick = (ev) => {
            ev.stopPropagation();
            if (typeof toggleAudioMixSetting === 'function') toggleAudioMixSetting();
            mixItem.innerHTML = `<i class="fas fa-random" style="color:${isAudioMixEnabled ? '#30d158' : '#8e8e93'}"></i> Audio Mix: ${isAudioMixEnabled ? 'ON (10s)' : 'OFF'}`;
            if (typeof showTempMessage === 'function') {
                showTempMessage(isAudioMixEnabled ? ' Audio Mix: ON' : ' Audio Mix: OFF');
            }
            if (!isAudioMixEnabled) setMixingWordVisible(false);
        };
        menu.appendChild(mixItem);
    }
    mixItem.innerHTML = `<i class="fas fa-random" style="color:${isAudioMixEnabled ? '#30d158' : '#8e8e93'}"></i> Audio Mix: ${isAudioMixEnabled ? 'ON (10s)' : 'OFF'}`;
};

// 3. Manual click = 0:00 (no mix), Queue/Auto-next = 0:10 + 10s crossfade
playWithNativeMix = function (url, crossfade = 10.0, startAt = 10.0) {
    const plugin = getNativeAudio();
    if (plugin) {
        setupNativeAudioListeners();

        const useMix = isAudioMixEnabled && window._isAutoMixTransition === true;
        window._isAutoMixTransition = false;

        if (useMix) {
            setMixingWordVisible(true);
            clearTimeout(_mixingOffTimer);
            _mixingOffTimer = setTimeout(() => setMixingWordVisible(false), (crossfade + 0.3) * 1000);
        } else {
            clearTimeout(_mixingOffTimer);
            setMixingWordVisible(false);
        }

        plugin.playMix({
            url,
            crossfade: useMix ? crossfade : 0,
            fadeDuration: useMix ? crossfade : 0,
            startAt: useMix ? startAt : 0,
            startOffset: useMix ? startAt : 0,
            mixEnabled: useMix
        });
        isNativePlaying = true;
        if (window.__amUnlockMiniPlayer) window.__amUnlockMiniPlayer();
        return true;
    }
    return false;
};

// 4. Auto-mix trigger: next song ko signal do ki woh queue se aa raha hai
triggerAutoMixNext = function () {
    const now = Date.now();
    if (now - _lastAutoMixAt < 4000) return;
    _lastAutoMixAt = now;

    window._isAutoMixTransition = true;
    if (typeof nextSong === 'function') nextSong();
};


/* ================= CENTRAL NOW-PLAYING STATE SYNC ================= */
function syncNowPlayingUI() {
    if (typeof audio === 'undefined' || !audio) return;

    const isPlaying = !audio.paused && !audio.ended;
    const activeSong = (typeof window.__tempPlayingSong !== 'undefined' && window.__tempPlayingSong)
        || (Array.isArray(playlist) && playlist[currentIndex])
        || null;

    // 1. Play/Pause icons (Full Player + Mini Player + Equalizer bars)
    if (typeof updatePlayIcons === 'function') {
        updatePlayIcons(isPlaying);
    }

    // 2. Title, Artist & Cover sync (agar activeSong hai)
    if (activeSong) {
        const imgSrc = activeSong.img || (typeof defaultImg !== 'undefined' ? defaultImg : '');
        const pTitle = document.getElementById('player-title');
        const pArtist = document.getElementById('player-artist');
        const mTitle = document.getElementById('mini-title');
        const mArtist = document.getElementById('mini-artist');
        const mImg = document.getElementById('mini-img');
        const pImg = document.getElementById('song-image');

        if (pTitle && pTitle.innerText !== activeSong.name) pTitle.innerText = activeSong.name || ' Music';
        if (pArtist && pArtist.innerText !== activeSong.artist) pArtist.innerText = activeSong.artist || '';
        if (mTitle && mTitle.innerText !== activeSong.name) mTitle.innerText = activeSong.name || 'Title';
        if (mArtist && mArtist.innerText !== activeSong.artist) mArtist.innerText = activeSong.artist || '';
        if (mImg && imgSrc && mImg.src !== imgSrc) mImg.src = imgSrc;
        if (pImg && imgSrc && pImg.src !== imgSrc) pImg.src = imgSrc;

        // 3. Mini player ko visible rakho agar full player minimized hai
        const mini = document.getElementById('mini-player');
        const pScreen = document.getElementById('player-screen');
        const playerIsMinimized = !pScreen || pScreen.style.display === 'none' || pScreen.classList.contains('minimized');
        if (mini && playerIsMinimized && activeSong.name) {
            mini.style.display = 'flex';
            mini.classList.remove('hidden');
            mini.style.opacity = '1';
        }
    }

    // 4. MediaSession playbackState (iOS Lock Screen / Now Playing)
    if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    }

    // 5. List highlight & equalizer
    if (typeof updatePlayingUI === 'function') updatePlayingUI();
}

// Har native audio event par auto-sync
if (typeof audio !== 'undefined' && audio) {
    ['play', 'playing', 'pause', 'ended', 'loadedmetadata', 'seeked'].forEach((evt) => {
        audio.addEventListener(evt, syncNowPlayingUI);
    });
}

/* ===== FULLSCREEN LYRICS TOGGLE ===== */
(function initFullscreenLyricsMode() {
    function ensureHeader() {
        let header = document.getElementById('lyrics-fs-header');
        if (header) return header;
        header = document.createElement('div');
        header.id = 'lyrics-fs-header';
        header.innerHTML = `
            <img id="lyrics-fs-cover" alt="">
            <div class="fs-meta">
                <div class="fs-title" id="lyrics-fs-title">Lyrics</div>
                <div class="fs-artist" id="lyrics-fs-artist"></div>
            </div>
            <button id="lyrics-fs-close" aria-label="Close lyrics">✕</button>
        `;
        document.body.appendChild(header);
        header.querySelector('#lyrics-fs-close').addEventListener('click', (e) => {
            e.stopPropagation();
            window.toggleLyricsFullscreen(false);
        });
        return header;
    }

    window.toggleLyricsFullscreen = function(force) {
        const view = document.getElementById('synced-lyrics-view');
        if (!view) return;
        const header = ensureHeader();
        const willOpen = (typeof force === 'boolean') ? force : !view.classList.contains('lyrics-fullscreen');

        view.classList.toggle('lyrics-fullscreen', willOpen);
        header.classList.toggle('show', willOpen);
        document.body.style.overflow = willOpen ? 'hidden' : '';

        if (willOpen) {
            const active = (typeof getCurrentlyPlayingSong === 'function') ? getCurrentlyPlayingSong() : null;
            const cover = document.getElementById('lyrics-fs-cover');
            const titleEl = document.getElementById('lyrics-fs-title');
            const artistEl = document.getElementById('lyrics-fs-artist');
            const coverSrc = active?.img || document.getElementById('song-image')?.src || '';
            if (cover) cover.src = coverSrc;
            if (coverSrc) view.style.setProperty('--lyrics-bg', `url("${coverSrc}")`);
            if (titleEl) titleEl.textContent = active?.name || document.getElementById('player-title')?.innerText || 'Lyrics';
            if (artistEl) artistEl.textContent = active?.artist || document.getElementById('player-artist')?.innerText || '';

            setTimeout(() => {
                view.querySelector('.lyric-line.active')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 80);
        }
    };

    function bindTapToExpand() {
        const view = document.getElementById('synced-lyrics-view');
        if (!view || view.__fsBound) return;
        view.__fsBound = true;
        view.addEventListener('click', (e) => {
            if (e.target.closest('.lyric-line') && view.classList.contains('lyrics-fullscreen')) return;
            if (!view.classList.contains('lyrics-fullscreen')) {
                window.toggleLyricsFullscreen(true);
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindTapToExpand);
    } else {
        bindTapToExpand();
    }
    setTimeout(bindTapToExpand, 1500);
})();

/* ================= LANDSCAPE: LEFT HALF QUEUE, RIGHT HALF CONTROLS ================= */
function isLandscapePlayer() {
    return window.matchMedia('(orientation: landscape) and (max-height: 500px)').matches;
}
function syncLandscapeQueue() {
    const pScreen = document.getElementById('player-screen');
    const drawer = document.getElementById('am-queue-drawer');
    const playerOpen = pScreen && pScreen.style.display !== 'none' && !pScreen.classList.contains('minimized');
    if (isLandscapePlayer() && playerOpen) {
        if (drawer && drawer.dataset.open === 'true') {
            drawer.classList.add('am-landscape-half');
        } else if (!window.__landscapeQueueUserClosed && typeof openAppleQueueDrawer === 'function') {
            openAppleQueueDrawer();
            const d = document.getElementById('am-queue-drawer');
            if (d) { d.dataset.autoLandscape = 'true'; d.classList.add('am-landscape-half'); }
        }
    } else {
        window.__landscapeQueueUserClosed = false;
        if (drawer && drawer.dataset.autoLandscape === 'true' && typeof closeAppleQueueDrawer === 'function') {
            closeAppleQueueDrawer();
        } else if (drawer) {
            drawer.classList.remove('am-landscape-half');
        }
    }
}
(function initLandscapeQueue() {
    const mq = window.matchMedia('(orientation: landscape) and (max-height: 500px)');
    const onChange = () => { window.__landscapeQueueUserClosed = false; syncLandscapeQueue(); };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
    window.addEventListener('orientationchange', () => setTimeout(onChange, 80));
    // Queue button se landscape me band kare to turant dobara na khule
    const origToggle = window.toggleAppleQueueDrawer;
    if (typeof origToggle === 'function') {
        window.toggleAppleQueueDrawer = function() {
            const d = document.getElementById('am-queue-drawer');
            if (isLandscapePlayer() && d && d.dataset.open === 'true') window.__landscapeQueueUserClosed = true;
            else window.__landscapeQueueUserClosed = false;
            origToggle();
        };
    }
})();

/* ============================================================================
   SOUND ENGINE — EQ PRESETS + VOLUME NORMALIZATION (2026-12-29)
   Search: SOUND ENGINE
   - 5-band EQ (60 / 230 / 910 / 3600 / 14000 Hz), presets: Clarity (DEFAULT, vocal focus), Bass+ (Improved Bass, secondary), Flat
   - Volume normalization: slow loudness AGC + gentle compressor (no pumping,
     no clipping from bass boost). Learned gain per song is cached.
   - Safety: graph is created only after a song actually starts playing with
     crossOrigin='anonymous' (proves the stream allows CORS, so routing it
     through WebAudio cannot silence it). JioSaavn / Cloudinary / Audius
     streams all send Access-Control-Allow-Origin: * (verified 2026-12-29).
     Blob / local / Drive / offline-cache songs are same-origin, always safe.
   - If a stream ever fails CORS load before the graph exists, playback falls
     back to direct (no EQ) automatically. Sound Engine OFF = flat + unity
     gain now, and no graph at all on next app open.
   - Native Capacitor AudioBridge path is left untouched (web element only).
   Manual tweak: preset dB values are in AM_EQ_PRESETS below.
   ============================================================================ */
(function initAmSoundEngine() {
    var AM_EQ_FREQS = [60, 230, 910, 3600, 14000];
    var AM_EQ_TYPES = ['lowshelf', 'peaking', 'peaking', 'peaking', 'highshelf'];
    var AM_EQ_PRESETS = {
        flat:    { gains: [0, 0, 0, 0, 0],          preamp: 1.0 },
        bass:    { gains: [3.5, -1.5, 0.5, 2, 2],   preamp: 0.85 }, // Improved Bass (2026-12-29): refined, not full bass boost — moderate low shelf, low-mid cut for no muddiness, clarity highs
        clarity: { gains: [-2, -2, 2.5, 5, 4],   preamp: 0.78 } // Clarity DEFAULT (2026-12-29): vocal focus — low-mid mud cut (230Hz), presence (3.6kHz) + air (14kHz), halka bass trim
    };
    var AM_TARGET_RMS = 0.20;   // normalization target loudness
    var AM_GAIN_MIN = 0.55;
    var AM_GAIN_MAX = 1.75;

    function lsGet(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
    function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

    var state = {
        engineOn: lsGet('am_sound_engine', 'on') !== 'off',
        // Default = Clarity. Saved value sirf tab hota hai jab user ne khud preset tap kiya ho
        // (amSetEqPreset likhta hai), isliye purana default-bass user apne aap Clarity par aa jayega,
        // aur jisne khud Bass+/Flat chuna tha uski choice barkarar rahegi.
        preset: AM_EQ_PRESETS[lsGet('am_eq_preset', 'clarity')] ? lsGet('am_eq_preset', 'clarity') : 'clarity',
        normalize: lsGet('am_normalize', 'on') !== 'off',
        ctx: null, source: null, filters: [], preamp: null,
        normGain: null, comp: null, analyser: null, fadeGain: null,
        graphReady: false, bypassed: false, agcTimer: null, agcTicks: 0,
        currentGain: 0.9, lastSrcKey: null, errorRetriedFor: null,
        silentTimer: null, silentTicks: 0, silentRecoveredFor: null,
        outAnalyser: null, recoverStage: 0, recoverForSrc: null, lastPlayAt: 0
    };

    function getAudioEl() { return document.getElementById('main-audio'); }
    function nativePluginActive() {
        try { return !!(window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AudioBridge); }
        catch (e) { return false; }
    }
    function srcIsGraphSafe(el) {
        var src = el.currentSrc || el.src || '';
        if (!src) return false;
        if (src.indexOf('blob:') === 0 || src.indexOf('data:') === 0) return true;
        try {
            var u = new URL(src, location.href);
            if (u.origin === location.origin) return true;
        } catch (e) { return true; }
        // Cross-origin stream: safe only if it was loaded in CORS mode and
        // reached 'playing' (load would have failed otherwise).
        return el.crossOrigin === 'anonymous';
    }
    function srcKey(src) { return (src || '').split('?')[0].slice(-140); }

    function loadGainCache() {
        try { return JSON.parse(lsGet('am_loudness_cache', '{}')) || {}; } catch (e) { return {}; }
    }
    function saveLearnedGain() {
        if (!state.lastSrcKey || state.agcTicks < 10 || !state.normalize) return;
        var cache = loadGainCache();
        cache[state.lastSrcKey] = Math.round(state.currentGain * 1000) / 1000;
        var keys = Object.keys(cache);
        if (keys.length > 200) delete cache[keys[0]];
        lsSet('am_loudness_cache', JSON.stringify(cache));
    }

    function applyPresetToFilters() {
        if (!state.graphReady) return;
        var p = state.engineOn ? AM_EQ_PRESETS[state.preset] : AM_EQ_PRESETS.flat;
        var t = state.ctx.currentTime;
        state.filters.forEach(function (f, i) {
            f.gain.setTargetAtTime(p.gains[i], t, 0.05);
        });
        state.preamp.gain.setTargetAtTime(p.preamp, t, 0.05);
        if (!state.engineOn || !state.normalize) {
            state.currentGain = 1;
            state.normGain.gain.setTargetAtTime(1, t, 0.1);
        }
        // Compressor: gentle glue when engine on, transparent when off.
        state.comp.threshold.setTargetAtTime(state.engineOn ? -8 : 0, t, 0.05);
        state.comp.ratio.setTargetAtTime(state.engineOn ? 6 : 1, t, 0.05);
    }

    function createGraph(el) {
        if (state.graphReady || !state.engineOn || nativePluginActive()) return;
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try {
            state.ctx = new AC();
            state.source = state.ctx.createMediaElementSource(el);
            var node = state.source;
            state.filters = AM_EQ_FREQS.map(function (freq, i) {
                var f = state.ctx.createBiquadFilter();
                f.type = AM_EQ_TYPES[i];
                f.frequency.value = freq;
                f.Q.value = 1;
                f.gain.value = 0;
                node.connect(f);
                node = f;
                return f;
            });
            state.preamp = state.ctx.createGain();
            node.connect(state.preamp);
            state.analyser = state.ctx.createAnalyser();
            state.analyser.fftSize = 2048;
            state.preamp.connect(state.analyser); // loudness tap (pre-normalization)
            state.normGain = state.ctx.createGain();
            state.normGain.gain.value = state.currentGain;
            state.preamp.connect(state.normGain);
            state.comp = state.ctx.createDynamicsCompressor();
            state.comp.knee.value = 18;
            state.comp.attack.value = 0.004;
            state.comp.release.value = 0.24;
            state.normGain.connect(state.comp);
            /* SOUND GLITCH FIX: master fade — pause/resume/track-change
               par jhatka (burst) nahi, smooth ramp. Graph bante hi 0 se
               shuru, playing par upar ramp hota hai. */
            state.fadeGain = state.ctx.createGain();
            state.fadeGain.gain.value = 0;
            state.comp.connect(state.fadeGain);
            state.fadeGain.connect(state.ctx.destination);
            /* SOUND 3RD SONG FIX: output analyser fade ke BAAD — purana
               analyser fade se pehle tha, isliye fade 0 par atka ho to
               watchdog ko gaana sunai deta tha aur asli silence kabhi
               pakdi hi nahi jati thi (time chalta, awaaz nahi). */
            state.outAnalyser = state.ctx.createAnalyser();
            state.outAnalyser.fftSize = 2048;
            state.fadeGain.connect(state.outAnalyser);
            state.graphReady = true;
            /* SOUND 3RD SONG FIX: iOS ctx ko 'interrupted' kar deta hai
               (call/notification/track change) — wapas running hote hi
               fade 1, interrupted hote hi resume try. */
            try {
                state.ctx.onstatechange = function () {
                    var el2 = getAudioEl();
                    if (!el2 || el2.paused) return;
                    if (state.ctx.state === 'running') { if (!state.bypassed) rampFade(1, 0.12); }
                    else state.ctx.resume().catch(function () {});
                };
            } catch (e) {}
            applyPresetToFilters();
            // Artist iframe ke tap se graph bane to context suspended reh
            // sakta hai (parent ko direct gesture nahi milta) — turant resume.
            if (state.ctx.state === 'suspended') state.ctx.resume().catch(function () {});
            startAgc(el);
            console.log('SOUND ENGINE: graph ready, preset=' + state.preset + ', normalize=' + state.normalize);
        } catch (e) {
            console.warn('SOUND ENGINE: graph failed, direct playback continues', e);
            state.graphReady = false;
        }
    }

    function measureOutRms() {
        if (!state.outAnalyser) return measureRms();
        var buf = new Uint8Array(state.outAnalyser.fftSize);
        state.outAnalyser.getByteTimeDomainData(buf);
        var sum = 0;
        for (var i = 0; i < buf.length; i++) {
            var v = (buf[i] - 128) / 128;
            sum += v * v;
        }
        return Math.sqrt(sum / buf.length);
    }
    function measureRms() {
        if (!state.analyser) return 0;
        var buf = new Uint8Array(state.analyser.fftSize);
        state.analyser.getByteTimeDomainData(buf);
        var sum = 0;
        for (var i = 0; i < buf.length; i++) {
            var v = (buf[i] - 128) / 128;
            sum += v * v;
        }
        return Math.sqrt(sum / buf.length);
    }

    // Pure AGC step (also unit-tested): loud songs come down fast, quiet
    // songs come up slowly, so volume never pumps.
    function agcStep(gain, rms) {
        if (rms < 0.015) return gain; // silence / intro: hold
        var desired = Math.min(AM_GAIN_MAX, Math.max(AM_GAIN_MIN, AM_TARGET_RMS / rms));
        var rate = desired < gain ? 0.18 : 0.05;
        return gain + (desired - gain) * rate;
    }

    function startAgc(el) {
        if (state.agcTimer) return;
        state.agcTimer = setInterval(function () {
            if (!state.graphReady || el.paused || el.ended) return;
            if (!state.engineOn || !state.normalize) return;
            if (el.currentTime < 2) return; // let the intro settle
            var rms = measureRms();
            var next = agcStep(state.currentGain, rms);
            if (Math.abs(next - state.currentGain) > 0.001) {
                state.currentGain = next;
                state.normGain.gain.setTargetAtTime(next, state.ctx.currentTime, 0.12);
            }
            state.agcTicks++;
        }, 300);
    }

    function onNewTrack(el) {
        saveLearnedGain();
        state.recoverStage = 0; state.recoverForSrc = null; state.silentTicks = 0;
        state.lastSrcKey = srcKey(el.currentSrc || el.src);
        state.agcTicks = 0;
        var cached = loadGainCache()[state.lastSrcKey];
        state.currentGain = (state.engineOn && state.normalize)
            ? (typeof cached === 'number' ? cached : 0.9)
            : 1;
        if (state.graphReady) {
            state.normGain.gain.setTargetAtTime(state.currentGain, state.ctx.currentTime, 0.08);
        }
    }

    /* SOUND GLITCH FIX (Vijay 2026-12-31): pause->play par jhatke wali
       awaaz aur agle gaane par sirf time chalna, awaaz na aana.
       Wajah: iOS pause/track-change par AudioContext suspend kar deta
       hai; media element bajta rehta hai (time chalta hai) par graph
       silent hota hai, aur jab context der se resume hota hai to
       burst/jhatka aata hai. Mini controls ka guard tap ko document
       tak jaane nahi deta, isliye purana document-click resume un
       taps par chalta hi nahi tha. Fix: capture-phase gesture resume
       (guard se pehle), gesture ke andar ensureAudible, master fade
       ramp, aur silent watchdog. */
    function rampFade(to, seconds) {
        if (!state.fadeGain || !state.ctx) return;
        try {
            var t = state.ctx.currentTime;
            var g = state.fadeGain.gain;
            g.cancelScheduledValues(t);
            g.setValueAtTime(g.value, t);
            g.linearRampToValueAtTime(to, t + (seconds || 0.12));
        } catch (e) {}
    }
    function reconnectWithDip(connectFn) {
        // Disconnect/connect ka click/jhatka fade dip se chhupao.
        rampFade(0, 0.03);
        setTimeout(function () {
            try { connectFn(); } catch (e) {}
            var el = getAudioEl();
            /* SOUND 3RD SONG FIX: load ke beech el.paused pal bhar ke liye
               true hota hai — purana check fade 0 par chhod deta tha aur
               phir koi 'playing' event nahi aata tha. Play intent ho to
               fade wapas 1 karo, pause handler asli pause par 0 karega. */
            if (el && (!el.paused || Date.now() - state.lastPlayAt < 4000)) rampFade(1, 0.12);
        }, 40);
    }
    function restoreGraph() {
        if (!state.graphReady || !state.bypassed || !state.source || !state.filters.length) return;
        state.bypassed = false;
        reconnectWithDip(function () {
            state.source.disconnect();
            state.source.connect(state.filters[0]);
        });
        rampFade(1, 0.14);
    }
    function bypassGraph() {
        // EQ chhodkar source seedha fade/destination par. Note: context
        // suspended ho to ye bhi silent hai — asal ilaaj gesture ke
        // andar resume hai (capture listener + mini control), bypass
        // sirf EQ-side gadbad ke liye hai.
        if (!state.graphReady || state.bypassed || !state.source) return;
        state.bypassed = true;
        reconnectWithDip(function () {
            state.source.disconnect();
            /* SOUND 3RD SONG FIX: bypass fadeGain se NAHI, seedha
               destination — fade 0 par atka ho to purana bypass bhi
               silent rehta tha. Output analyser tap watchdog ke liye. */
            state.source.connect(state.ctx.destination);
            if (state.outAnalyser) { try { state.source.connect(state.outAnalyser); } catch (e) {} }
        });
        console.warn('SOUND ENGINE: direct bypass for audible playback');
    }
    /* SOUND 3RD SONG FIX (Vijay 2026-12-31): 1-2 gaane chalte, 3rd par
       sirf time chalta, awaaz nahi. Wajahen: (1) watchdog analyser fade
       se pehle tha — fade 0 atka ho to silence dikhti hi nahi thi;
       (2) bypass bhi fadeGain se ja raha tha; (3) bypass me analyser
       disconnected tha, watchdog har gaane par jhoothi silence dekh ke
       blob recovery karta tha, jo kabhi fail hoke gaana silent chhod
       deti thi; (4) ctx 'interrupted' (iOS) par watchdog bas resume
       try karke laut jata tha. Ab: output analyser (fade ke baad),
       tez watchdog (400ms, ~1.2s silence), recovery ladder —
       fade force -> ctx resume -> direct bypass -> blob (aakhri). */
    function blobRecover(el, src) {
        var at = el.currentTime;
        console.warn('SOUND ENGINE: silent track, blob recovery for', src);
        fetch(src, { mode: 'cors' }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.blob();
        }).then(function (blob) {
            el.src = URL.createObjectURL(blob);
            el.load();
            var seek = function () {
                try { el.currentTime = at; } catch (e) {}
                el.removeEventListener('loadedmetadata', seek);
            };
            el.addEventListener('loadedmetadata', seek);
            state.lastPlayAt = Date.now();
            return el.play();
        }).catch(function () {
            console.warn('SOUND ENGINE: blob recovery failed, direct bypass');
            bypassGraph();
            if (state.ctx && state.ctx.state !== 'running') state.ctx.resume().catch(function () {});
        });
    }
    function startSilentWatchdog(el) {
        if (state.silentTimer) return;
        state.silentTimer = setInterval(function () {
            if (!state.graphReady || !el || el.paused || el.ended) { state.silentTicks = 0; return; }
            if (el.currentTime < 1.2 || el.muted || el.volume <= 0) { state.silentTicks = 0; return; }
            var src = el.currentSrc || el.src || '';
            if (state.recoverForSrc !== src) { state.recoverForSrc = src; state.recoverStage = 0; }
            var ctxRunning = state.ctx && state.ctx.state === 'running';
            var audible = ctxRunning && measureOutRms() >= 0.0005;
            if (audible) { state.silentTicks = 0; state.recoverStage = 0; return; }
            state.silentTicks++;
            if (state.silentTicks < 3) return; /* ~1.2s digital silence */
            state.silentTicks = 0;
            state.recoverStage++;
            console.warn('SOUND ENGINE: silent while playing, recovery stage', state.recoverStage, 'ctx=' + (state.ctx && state.ctx.state));
            if (state.recoverStage === 1) {
                /* Fade atka ho sakta hai — force 1 + ctx resume */
                if (state.fadeGain && state.fadeGain.gain.value < 0.9) rampFade(1, 0.08);
                if (!ctxRunning && state.ctx) state.ctx.resume().catch(function () {});
                if (el.volume <= 0) el.volume = 1;
                el.muted = false;
            } else if (state.recoverStage === 2) {
                /* EQ chain chhodo, seedha destination */
                if (!state.bypassed) bypassGraph();
                else if (state.ctx && state.ctx.state !== 'running') state.ctx.resume().catch(function () {});
            } else if (state.recoverStage === 3) {
                if (src && src.indexOf('blob:') !== 0 && state.silentRecoveredFor !== src) {
                    state.silentRecoveredFor = src;
                    blobRecover(el, src);
                } else if (state.ctx && state.ctx.state !== 'running') {
                    state.ctx.resume().catch(function () {});
                }
            } else {
                /* Aakhri koshish har cycle: resume + fade, stage reset
                   taaki ladder phir se chale, gaana silent na rahe */
                if (state.ctx && state.ctx.state !== 'running') state.ctx.resume().catch(function () {});
                rampFade(1, 0.08);
                state.recoverStage = 1;
            }
        }, 400);
    }
    function resumeCtx() {
        if (!state.ctx) return Promise.resolve(true);
        if (state.ctx.state === 'running') { restoreGraph(); return Promise.resolve(true); }
        return state.ctx.resume().then(function () {
            if (state.ctx.state === 'running') restoreGraph();
            return state.ctx.state === 'running';
        }).catch(function () { return false; });
    }
    function ensureAudible() {
        state.lastPlayAt = Date.now();
        if (!state.graphReady || !state.ctx) return Promise.resolve(true);
        /* SOUND 3RD SONG FIX: bypassed ho tab bhi ctx running hona
           chahiye — purana code bypass par bina check laut jata tha. */
        if (state.ctx.state === 'running') {
            if (!state.bypassed && state.fadeGain && state.fadeGain.gain.value < 0.9) rampFade(1, 0.12);
            return Promise.resolve(true);
        }
        return resumeCtx().then(function (ok) {
            if (!ok && state.ctx.state !== 'running' && !state.bypassed) bypassGraph();
            if (!state.bypassed) rampFade(1, 0.12);
            return true;
        });
    }
    function isAudible() {
        return !state.graphReady || state.bypassed || !state.ctx || state.ctx.state === 'running';
    }

    function bindAudio(el) {
        if (!el || el.__amSoundBound) return;
        el.__amSoundBound = true;
        if (!state.engineOn) el.removeAttribute('crossorigin');
        else if (!el.crossOrigin) el.crossOrigin = 'anonymous';

        el.addEventListener('playing', function () {
            state.lastPlayAt = Date.now();
            resumeCtx();
            if (state.engineOn && !state.graphReady && srcIsGraphSafe(el)) createGraph(el);
            ensureAudible();
            /* SOUND GLITCH FIX: resume ke baad fade 0->1 smooth, burst nahi */
            rampFade(1, 0.14);
            startSilentWatchdog(el);
            var key = srcKey(el.currentSrc || el.src);
            if (key && key !== state.lastSrcKey) onNewTrack(el);
        });
        /* SOUND 3RD SONG FIX: har naye track par canplay se hi ctx/fade
           pakka karo, 'playing' ka intezaar nahi. */
        el.addEventListener('canplay', function () { if (!el.paused) ensureAudible(); });
        el.addEventListener('loadeddata', function () { if (!el.paused) ensureAudible(); });
        el.addEventListener('ended', saveLearnedGain);
        el.addEventListener('pause', function () {
            saveLearnedGain();
            /* SOUND 3RD SONG FIX: gaana khatam (ended) ya track-change ke
               pause par fade 0 mat karo — auto-next me 'playing' kabhi
               fade uthane se pehle nikal jata tha aur 3rd gaana silent
               reh jata tha. Sirf beech me roke (user pause) par dip. */
            if (!el.ended && el.currentTime > 0.3 && Date.now() - state.lastPlayAt > 600) rampFade(0, 0.03);
        });
        el.addEventListener('error', function () {
            var src = el.currentSrc || el.src || '';
            if (!src || src.indexOf('blob:') === 0 || state.errorRetriedFor === src) return;
            state.errorRetriedFor = src;
            if (!state.graphReady && el.crossOrigin === 'anonymous') {
                // Stream refused CORS load: fall back to direct playback.
                console.warn('SOUND ENGINE: CORS load failed, direct fallback for', src);
                el.removeAttribute('crossorigin');
                el.src = src;
                el.load();
                el.play().catch(function () {});
            } else if (state.graphReady) {
                // Graph exists: try fetching as blob so sound keeps flowing.
                fetch(src, { mode: 'cors' }).then(function (r) {
                    if (!r.ok) throw new Error('HTTP ' + r.status);
                    return r.blob();
                }).then(function (blob) {
                    el.src = URL.createObjectURL(blob);
                    el.play().catch(function () {});
                }).catch(function () {
                    if (typeof showTempMessage === 'function') {
                        showTempMessage('⚠️ Is gaane par Sound Engine nahi chalega — Settings me OFF karke app reopen karo');
                    }
                });
            }
        });
        /* SOUND GLITCH FIX: capture-phase — mini controls ka guard
           bubble-phase me stopPropagation karta hai, isliye purane
           bubble listeners un taps par chalte hi nahi the aur context
           suspended reh jata tha (agla gaana silent). Capture gesture
           ke andar, sabse pehle resume karta hai. */
        document.addEventListener('pointerdown', resumeCtx, { passive: true, capture: true });
        document.addEventListener('touchend', resumeCtx, { passive: true, capture: true });
        document.addEventListener('click', resumeCtx, { capture: true });
        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) resumeCtx();
        });
    }

    function refreshSoundUI() {
        ['flat', 'bass', 'clarity'].forEach(function (name) {
            var btn = document.getElementById('am-eq-' + name);
            if (!btn) return;
            var active = state.preset === name;
            btn.style.background = active ? '#ff3b30' : 'rgba(255,255,255,0.08)';
            btn.style.color = active ? '#fff' : '#ccc';
            btn.style.fontWeight = active ? 'bold' : 'normal';
        });
        var norm = document.getElementById('am-norm-toggle');
        if (norm) {
            norm.textContent = state.normalize ? 'ON' : 'OFF';
            norm.style.background = state.normalize ? '#30d158' : 'rgba(255,255,255,0.12)';
            norm.style.color = state.normalize ? '#000' : '#ccc';
        }
        var eng = document.getElementById('am-engine-toggle');
        if (eng) {
            eng.textContent = state.engineOn ? 'ON' : 'OFF';
            eng.style.background = state.engineOn ? '#30d158' : 'rgba(255,255,255,0.12)';
            eng.style.color = state.engineOn ? '#000' : '#ccc';
        }
    }

    window.amSetEqPreset = function (name) {
        if (!AM_EQ_PRESETS[name]) return;
        state.preset = name;
        lsSet('am_eq_preset', name);
        if (!state.engineOn) { state.engineOn = true; lsSet('am_sound_engine', 'on'); }
        var el = getAudioEl();
        if (el && !el.crossOrigin) el.crossOrigin = 'anonymous';
        applyPresetToFilters();
        refreshSoundUI();
        if (typeof showTempMessage === 'function') {
            showTempMessage('🎧 EQ: ' + (name === 'bass' ? 'Bass+' : name.charAt(0).toUpperCase() + name.slice(1)) +
                (state.graphReady ? '' : ' (gaana bajte hi lagega)'));
        }
    };
    window.amToggleNormalize = function () {
        state.normalize = !state.normalize;
        lsSet('am_normalize', state.normalize ? 'on' : 'off');
        if (state.graphReady) {
            if (!state.normalize) {
                state.currentGain = 1;
                state.normGain.gain.setTargetAtTime(1, state.ctx.currentTime, 0.1);
            } else {
                state.agcTicks = 0;
            }
        }
        refreshSoundUI();
        if (typeof showTempMessage === 'function') {
            showTempMessage('🔊 Volume Normalization: ' + (state.normalize ? 'ON' : 'OFF'));
        }
    };
    window.amToggleSoundEngine = function () {
        state.engineOn = !state.engineOn;
        lsSet('am_sound_engine', state.engineOn ? 'on' : 'off');
        var el = getAudioEl();
        if (el) {
            if (state.engineOn && !el.crossOrigin) el.crossOrigin = 'anonymous';
            if (!state.engineOn && !state.graphReady) el.removeAttribute('crossorigin');
        }
        applyPresetToFilters(); // OFF = flat + unity gain (transparent)
        refreshSoundUI();
        if (typeof showTempMessage === 'function') {
            showTempMessage(state.engineOn
                ? '🎧 Sound Engine ON (next gaane se pakka lagega)'
                : '🎧 Sound Engine OFF — original sound');
        }
    };
    window.__amSound = { state: state, agcStep: agcStep, presets: AM_EQ_PRESETS, refreshSoundUI: refreshSoundUI, resume: resumeCtx, ensureAudible: ensureAudible, isAudible: isAudible };

    function boot() {
        bindAudio(getAudioEl());
        refreshSoundUI();
        // Settings khulte hi UI fresh dikhao
        if (typeof window.openSettings === 'function' && !window.openSettings.__amSoundWrapped) {
            var orig = window.openSettings;
            window.openSettings = function () { orig(); refreshSoundUI(); };
            window.openSettings.__amSoundWrapped = true;
        }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
    setTimeout(boot, 1200);
})();


/* ============================================================
   OTA LIVE UPDATE — boot-ok mark + Settings version (search: OTA LIVE UPDATE)
   Bootstrap index.html head me hai. Ye module sirf batata hai ki cached
   code sahi boot ho gaya, taaki kharab bundle fallback na trigger kare.
   ============================================================ */
(function () {
    'use strict';
    function markGood() {
        try {
            if (window.__amOtaAppliedCommit) {
                localStorage.setItem('am_ota_good_commit', window.__amOtaAppliedCommit);
                localStorage.removeItem('am_ota_attempts');
                console.log('[OTA] boot ok, version', window.__amOtaAppliedCommit.slice(0, 7));
            }
            var v = document.getElementById('am-ota-version');
            if (v) v.textContent = 'Version: ' + (window.__amOtaCommit ? window.__amOtaCommit.slice(0, 7) : 'bundled');
        } catch (e) {}
    }
    if (document.readyState === 'complete') setTimeout(markGood, 1500);
    else window.addEventListener('load', function () { setTimeout(markGood, 1500); });
    window.amOtaVersion = function () { return window.__amOtaCommit || 'bundled'; };
})();
