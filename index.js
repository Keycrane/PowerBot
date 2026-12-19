// =====================================================================
//  PowerBot (rewritten)
//  Requires: discord.js v14, express, dotenv   |   .env needs TOKEN=...
//  Privileged intents to enable in the Developer Portal:
//    SERVER MEMBERS INTENT and MESSAGE CONTENT INTENT
// =====================================================================
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const {
    Client,
    Events,
    GatewayIntentBits,
    MessageFlags,
    PermissionFlagsBits,
    SlashCommandBuilder,
} = require('discord.js');

const TOKEN = process.env.TOKEN;
if (!TOKEN) {
    console.error('Missing TOKEN in .env');
    process.exit(1);
}

// ---------------------------------------------------------------------
//  CONFIG
// ---------------------------------------------------------------------
const cfg = {
    maxPower: 100,
    powerDecay: 1,
    intervalMs: 400_000,                  // decay tick (~6.7 min)
    recoveryAmount: 93,
    recoveryDelayMs: 8 * 60 * 60 * 1000,  // 8 hours of blackout
    slowmodeSeconds: 10,

    operatorCooldownMs: 30_000,   // wait between repair attempts, per user
    adminsBypassCooldown: true,   // lets admins test without waiting

    ids: {
        powerChannel: '1479622905439719424',
        triviaChannel: '1492814491744731146',

        fireEyesRole: '1444801071838134464',
        lowPowerRole: '1479873423692927157',
        missingRole: '1479623741506846741',
        criticalSuccessRole: '1479623726319276174',
        criticalFailureRole: '1479623616319590451',
        backawaysRole: '1446339217763340298',

        // Tyros (1042092688801013901)  Kranes (1005390783924404274)
        saboteurUser: '1042092688801013901',
    },

    // Channels that get slowmode during a blackout
    slowChannels: [
        '1444811009507459073',
        '1444809596484059156',
        '1444804838729842838',
        '1444805065998205058',
        '1444805046251552880',
        '1444805255572230185',
        '1444805192364327002',
    ],
};

// ---------------------------------------------------------------------
//  QUESTIONS  (time is in ms)
// ---------------------------------------------------------------------
const MIN = 60_000;

const triviaPool = [
    { question: "What is 9 plus 10?\n**(PowerBot detected: Answer contains numbers only)**", answer: "19", time: 5 * MIN },
    { question: "Why was 6 afraid of seven?\n**(PowerBot detected: Answer contains numbers only, NO SPACES)**", answer: ["789", "67"], time: 5 * MIN },
    { question: "Who is the bestest backaways member?\n**(PowerBot detected: Answer is VERY WRONG. and has one word)**", answer: "Tyro", time: 5 * MIN },
    { question: "GLORY GREATEST COUNTRY!!!\n**(PowerBot detected: Answer has one word, or can have multiple)**", answer: ["Glory to arstotzka", "Arstotzka"], time: 5 * MIN },
    { question: "What is BA-1s original STEAM username?\n**(PowerBot detected: Answer has one word, without any numbers)**", answer: "Killer", time: 5 * MIN },
    { question: "What is David Lee's/Fire eyes IP address =)\n**(P0werB0t d3t##t3d# 3##)**", answer: ["IDK", "TELL ME IT DAVID", "TELLMEITDAVID", "TELL ME IT FIRE", "TELLMEITFIRE"], time: 20 * MIN },
    { question: "What IS Fire?\n**(PowerBot detected: Awnser is three words, and very mean :c)**", answer: ["Tree-Fucking pixie", "Tree Fucking pixie", "TreeFuckingPixie", "TreeFucking pixie"], time: 5 * MIN },
    { question: "*I need cash now call:*\n**(PowerBot detected: Answer contains numbers, letters, spaces, AND dashes)**", answer: "JG Wentworth 877-CASH-NOW", time: 5 * MIN },
    { question: "What is blue and smells like red paint?\n**(PowerBot detected: Answer has two words)**", answer: "Blue paint", time: 5 * MIN },
    { question: "Who is the ULTIMATE side character?\n**(PowerBot detected: Answer has one word, and is mean :c)**", answer: ["Stevan", "Yukito", "PowerBot"], time: 5 * MIN },
    { question: "Name one of my dogs =)\n**(Pow34 B0# #3T###3#: 3RR)**", answer: ["Jingle", "Oakley", "Bear", "tiny"], time: 20 * MIN },

    // --- more trivia ---
    { question: "What has keys but can't open locks?\n**(PowerBot detected: Answer has one word)**", answer: ["Keyboard", "Piano"], time: 5 * MIN },
    { question: "What do you call a group of crows?\n**(PowerBot detected: Answer has one word, and it is ominous)**", answer: ["Murder", "A murder"], time: 5 * MIN },
    { question: "Which SCP is known as 'The Sculpture'?\n**(PowerBot detected: Answer contains numbers only)**", answer: ["173", "SCP-173", "SCP 173"], time: 5 * MIN },
    { question: "What type of animal is SCP 682?\n**(PowerBot detected: Answer has one word)**", answer: "Reptile", time: 5 * MIN },
    { question: "How many bits are in a byte?\n**(PowerBot detected: Answer contains numbers only)**", answer: "8", time: 5 * MIN },
    { question: "What is the chemical symbol for gold?\n**(PowerBot detected: Answer has two letters)**", answer: "Au", time: 5 * MIN },
    { question: "What is the powerhouse of the cell?\n**(PowerBot detected: Answer has one word. Yes, really.)**", answer: ["Mitochondria", "The mitochondria", "Mitochondrion"], time: 5 * MIN },
];

const codePuzzlePool = [
    { question: "ERROR: Sequence corrupted\n2 4 8 16 ?", answer: "32", time: 30_000 },
    { question: "ERROR: Sequence corrupted\n5 10 20 40 ?", answer: "80", time: 30_000 },
    { question: "ERROR: Pattern failure\n1 1 2 3 5 ?", answer: "8", time: 30_000 },
    { question: "ERROR: Pattern failure\n3 6 9 12 ?", answer: "15", time: 30_000 },
    { question: "ERROR: Sequence corrupted\n100 90 80 70 ?", answer: "60", time: 30_000 },
    { question: "ERROR: Encoded Message\nRCVON IDIZ KGPN OZI", answer: "WHATS NINE PLUS TEN", time: 5 * MIN },
    { question: "ERROR: Encoded Message\nXIZ BSF ZPV USZJOH TP IBSE", answer: "WHY ARE YOU TRYING SO HARD", time: 5 * MIN },
    { question: "ERROR: Encoded Message\nNpcl bw pa pz zv tbjo lhzply", answer: "Give up it is so much easier", time: 5 * MIN },

    // --- more code puzzles ---
    { question: "ERROR: Sequence corrupted\n1 4 9 16 ?", answer: "25", time: 30_000 },
    { question: "ERROR: Sequence corrupted\n2 3 5 7 11 ?", answer: "13", time: 30_000 },
    { question: "ERROR: Pattern failure\n1 2 4 7 11 ?", answer: "16", time: 30_000 },
    { question: "ERROR: Pattern failure\n10 9 7 4 ?", answer: "0", time: 30_000 },
    { question: "ERROR: Sequence corrupted\n64 32 16 8 ?", answer: "4", time: 30_000 },
    { question: "ERROR: Sequence corrupted\n1 8 27 64 ?", answer: "125", time: 30_000 },
    { question: "ERROR: Sequence corrupted\nA C E G ?", answer: "I", time: 30_000 },
    { question: "ERROR: Arithmetic corrupted\n(12 x 3) - 6 = ?", answer: "30", time: 30_000 },
    { question: "SCRAMBLED: ckablout (lowercase)", answer: "blackout", time: 30_000 },
    { question: "ERROR: Encoded Message (binary)\n01010000 01001111 01010111 01000101 01010010", answer: "POWER", time: 5 * MIN },
    { question: "ERROR: Reversed Message\nGNIVAEL SI REWOP EHT", answer: "THE POWER IS LEAVING", time: 5 * MIN },
    { question: "ERROR: Encoded Message\nV NZ JNGPUVAT LBH", answer: "I AM WATCHING YOU", time: 5 * MIN },
    { question: "ERROR: Encoded Message\nWKH OLJKWV DUH IDLOLQJ", answer: "THE LIGHTS ARE FAILING", time: 5 * MIN },
    { question: "ERROR: Signal detected\n`- . .-. -- .. -. .- .-..`", answer: "TERMINAL", time: 5 * MIN },
    { question: "ERROR: Encoded Message\n16 15 23 5 18 2 15 20", answer: "POWERBOT", time: 5 * MIN },
    { question: "ERROR: Encoded Message\nKLDVI", answer: "POWER", time: 5 * MIN },
];

// Fire Eyes override puzzles
// Solutions:
//   - Number sequence: alternately subtract/add consecutive primes
//     (-2 +3 -5 +7 -11 +13 -17 +19 -23 +29 -31), so 36 - 31 = 5
//   - "Upx3ifo": Caesar shift of 15 over a 27-character alphabet (a-z plus "3")
const firesPuzzlePool = [
    { question: "ERROR Encoded Message: 23 21 24 19 26 15 28 11 30 7 36 ?", answer: "5", time: 60_000 },
    { question: "ERROR: Sequence corrupted → Upx3ifo", answer: "Failur3", time: 60_000 },
    { question: "SCRAMBLED: pometnoint (lowercase)", answer: "omnipotent", time: 10_000 },
    { question: "SCRAMBLED: aecphrotsta (lowercase)", answer: "catastrophe", time: 20_000 },
    { question: "ERROR: Sequence corrupted → 1 11 21 1211 111221 ?", answer: "312211", time: 60_000 },
    { question: "ERROR: Encoded Message → T1ZFUkxPQUQ=", answer: "OVERLOAD", time: 60_000 },
];

// ---------------------------------------------------------------------
//  CLIENT
// ---------------------------------------------------------------------
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
    ],
    // Nothing the bot sends can ping anyone unless we explicitly allow it.
    allowedMentions: { parse: [] },
});

// ---------------------------------------------------------------------
//  STATE  (persisted so a restart doesn't reset the grid)
// ---------------------------------------------------------------------
const STATE_FILE = path.join(__dirname, 'powerbot-state.json');

const state = {
    power: cfg.maxPower,
    isLocked: false,
    recoveryEndsAt: null,   // timestamp (ms) when the blackout ends
    missingUserId: null,
    lastOperatorId: null,
    powerMessageId: null,
};

function loadState() {
    try {
        Object.assign(state, JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')));
    } catch {
        /* first run or unreadable file: use defaults */
    }
}

function saveState() {
    try {
        fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
    } catch (err) {
        console.error('Could not save state:', err.message);
    }
}

// Runtime-only (not saved)
let powerMessage = null;
let lastLogMessage = null;
let recoveryTimeout = null;
let activeEvent = null;                 // non-null while trivia/puzzle/override is running
const operatorCooldowns = new Map();    // userId -> timestamp of their last accepted repair
let messageQueue = Promise.resolve();   // processes power-channel messages one at a time

// ---------------------------------------------------------------------
//  SMALL HELPERS
// ---------------------------------------------------------------------
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = n => Math.min(cfg.maxPower, Math.max(0, n));

function deleteLater(msg, ms) {
    setTimeout(() => msg.delete().catch(() => {}), ms);
}

function normalize(text) {
    return String(text).trim().toLowerCase().replace(/\s+/g, ' ');
}

function isCorrect(input, answer) {
    const options = Array.isArray(answer) ? answer : [answer];
    const guess = normalize(input);
    return guess.length > 0 && options.some(a => normalize(a) === guess);
}

async function getChannel(id) {
    const ch = await client.channels.fetch(id).catch(() => null);
    return ch && ch.isTextBased() ? ch : null;
}

// ---------------------------------------------------------------------
//  POWER BAR MESSAGE
// ---------------------------------------------------------------------
function powerBar() {
    const length = 20;
    const filled = Math.round((state.power / cfg.maxPower) * length);
    return '█'.repeat(filled) + '░'.repeat(length - filled);
}

let powerMessageChain = Promise.resolve();

// Serialised so two updates at once can never post two bars.
function updatePowerMessage() {
    powerMessageChain = powerMessageChain
        .then(async () => {
            const channel = await getChannel(cfg.ids.powerChannel);
            if (!channel) return;

            const content = `Power: ${powerBar()} (${state.power}%)`;

            if (powerMessage) {
                try {
                    await powerMessage.edit(content);
                    return;
                } catch {
                    powerMessage = null; // deleted or uneditable, post a new one
                }
            }
            powerMessage = await channel.send(content);
            state.powerMessageId = powerMessage.id;
            saveState();
        })
        .catch(err => console.error('Power message error:', err));
    return powerMessageChain;
}

// ---------------------------------------------------------------------
//  ROLE / SLOWMODE HELPERS
// ---------------------------------------------------------------------
// Discord rate-limits full member-list requests (a few per 30 seconds), so the
// list is fetched at most once per MEMBER_FETCH_COOLDOWN and the cache is used
// the rest of the time. The GuildMembers intent keeps the cache up to date.
const MEMBER_FETCH_COOLDOWN = 10 * 60 * 1000;
let lastMemberFetch = 0;

async function getAllMembers(guild) {
    const now = Date.now();
    const cacheIncomplete = guild.members.cache.size < guild.memberCount;
    if (cacheIncomplete && now - lastMemberFetch > MEMBER_FETCH_COOLDOWN) {
        lastMemberFetch = now;
        try {
            await guild.members.fetch();
        } catch (err) {
            console.error('Member fetch failed, using cached members:', err.message);
        }
    }
    return guild.members.cache;
}

async function setRoleForEveryone(guild, roleId, shouldHave) {
    const role = await guild.roles.fetch(roleId).catch(() => null);
    if (!role) return;

    if (!shouldHave) {
        // Only members who currently have the role matter, and role.members is cache-based.
        for (const member of [...role.members.values()]) {
            await member.roles.remove(role).catch(() => {});
        }
        return;
    }

    const members = await getAllMembers(guild);
    for (const member of members.values()) {
        if (member.user.bot || member.roles.cache.has(roleId)) continue;
        await member.roles.add(role).catch(() => {});
    }
}

async function setSlowmode(seconds) {
    for (const id of cfg.slowChannels) {
        const ch = await client.channels.fetch(id).catch(() => null);
        if (ch && ch.isTextBased() && typeof ch.setRateLimitPerUser === 'function') {
            await ch.setRateLimitPerUser(seconds).catch(console.error);
        }
    }
}

// ---------------------------------------------------------------------
//  BLACKOUT: LOCK / UNLOCK / RECOVERY
// ---------------------------------------------------------------------
function scheduleRecovery() {
    clearTimeout(recoveryTimeout);
    const delay = Math.max(0, (state.recoveryEndsAt ?? Date.now()) - Date.now());
    recoveryTimeout = setTimeout(async () => {
        recoveryTimeout = null;
        try {
            await applyPower(cfg.recoveryAmount); // power > 0 triggers the unlock
        } catch (err) {
            console.error('Recovery error:', err);
        }
    }, delay);
}

async function lockGrid() {
    if (state.isLocked) return;
    // Set flags immediately so overlapping calls can't lock twice.
    state.isLocked = true;
    state.recoveryEndsAt = Date.now() + cfg.recoveryDelayMs;
    saveState();
    scheduleRecovery(); // always scheduled, no matter who last operated

    const channel = await getChannel(cfg.ids.powerChannel);
    if (!channel || !channel.guild) return;
    const guild = channel.guild;

    await channel.permissionOverwrites
        .edit(guild.roles.everyone, { SendMessages: false })
        .catch(console.error);

    // The last operator "goes missing"
    if (state.lastOperatorId) {
        const member = await guild.members.fetch(state.lastOperatorId).catch(() => null);
        const role = await guild.roles.fetch(cfg.ids.missingRole).catch(() => null);
        if (member && role) {
            await member.roles.add(role).catch(console.error);
            state.missingUserId = member.id;
            saveState();
        }
    }

    await setRoleForEveryone(guild, cfg.ids.lowPowerRole, true);
    await setSlowmode(cfg.slowmodeSeconds);
    console.log(`Locked ${channel.name}`);
}

async function unlockGrid() {
    if (!state.isLocked) return;
    state.isLocked = false;
    state.recoveryEndsAt = null;
    clearTimeout(recoveryTimeout);
    recoveryTimeout = null;
    saveState();

    const channel = await getChannel(cfg.ids.powerChannel);
    if (!channel || !channel.guild) return;
    const guild = channel.guild;

    await channel.permissionOverwrites
        .edit(guild.roles.everyone, { SendMessages: true })
        .catch(console.error);

    await setRoleForEveryone(guild, cfg.ids.lowPowerRole, false);
    // The critical success / failure titles reset when the blackout ends
    await setRoleForEveryone(guild, cfg.ids.criticalSuccessRole, false);
    await setRoleForEveryone(guild, cfg.ids.criticalFailureRole, false);
    await setSlowmode(0);

    if (state.missingUserId) {
        const member = await guild.members.fetch(state.missingUserId).catch(() => null);
        const role = await guild.roles.fetch(cfg.ids.missingRole).catch(() => null);
        if (member && role) await member.roles.remove(role).catch(console.error);
        state.missingUserId = null;
        saveState();
    }
    console.log(`Unlocked ${channel.name}`);
}

// Locks when power hits 0, unlocks as soon as power is above 0 again.
async function syncLockState() {
    if (state.power === 0 && !state.isLocked) await lockGrid();
    else if (state.power > 0 && state.isLocked) await unlockGrid();
}

// ---------------------------------------------------------------------
//  POWER CHANGES
// ---------------------------------------------------------------------
function changePower(delta) {
    state.power = clamp(state.power + delta);
    saveState();
}

async function syncPower() {
    await syncLockState();
    await updatePowerMessage();
}

async function applyPower(delta) {
    changePower(delta);
    await syncPower();
}

// ---------------------------------------------------------------------
//  DECAY TICK
// ---------------------------------------------------------------------
async function tick() {
    try {
        await applyPower(state.power > 0 ? -cfg.powerDecay : 0);
    } catch (err) {
        console.error('Power tick error:', err);
    }
}

// ---------------------------------------------------------------------
//  NORMAL OPERATOR MESSAGES
// ---------------------------------------------------------------------
function rollOutcome() {
    const roll = Math.random();

    if (roll < 0.02) {
        return {
            delta: -rand(50, 75),
            roleId: cfg.ids.criticalFailureRole,
            text: `!!!CRITICAL FAILURE!!!\nST4Y 4W47 F40M M3!!!!!`,
        };
    }

    if (roll > 0.98) {
        return {
            delta: rand(50, 75),
            roleId: cfg.ids.criticalSuccessRole,
            text: `!!!CRITICAL SUCCESS!!!\nYay. You are my favorite meatbag.\nI'll tell the other bots about you :D`,
        };
    }

    if (roll < 0.15) {
        const delta = -rand(5, 15);
        let text;
        if (delta >= -7) text = `Idiot detected >:(\nMinor damage caused.`;
        else if (delta >= -11) text = `3RR0R.\nSY5T3M D454G3 D3TEC13D.\n3DUC4T3 TH15 1NDIV1DUAL PL7 :C`;
        else text = `[Sio ezzj bolncha gz ux\n Qcff sio mnij c: C bzfj sio?\n Wz nbz :clmn ni mzhy nbcm ni elvhz ch YGmu C ehiq siol mzxlzn]`;
        return { delta, roleId: null, text };
    }

    const delta = rand(5, 20);
    let text;
    if (delta <= 8) text = `System stabilization successful.\nUsage of duct tape was detected during repairs.\nYour success has surprised me.`;
    else if (delta <= 14) text = `System stabilization successful.\nMechanical services acceptable.\nThank you :)`;
    else text = `Major repair completed.\nPower grid efficiency restored.\nYou make me happy :D`;
    return { delta, roleId: null, text };
}

// Gives a role to one user and takes it away from everyone else,
// so only the most recent critical success / failure holds the title.
async function setSoleHolder(guild, roleId, userId) {
    const role = await guild.roles.fetch(roleId).catch(() => null);
    if (!role) return;

    // Take it from everyone else who holds it (cache-based, no gateway request)
    for (const member of [...role.members.values()]) {
        if (member.id !== userId) await member.roles.remove(role).catch(() => {});
    }

    // Give it to the new holder (single-user lookup, not a full member fetch)
    const holder = await guild.members.fetch(userId).catch(() => null);
    if (holder && !holder.roles.cache.has(roleId)) {
        await holder.roles.add(role).catch(console.error);
    }
}

function formatNote(content) {
    const note = (content || '(no note)').slice(0, 300);
    return note.split('\n').map(line => `> ${line}`).join('\n');
}

async function handleOperatorMessage(msg) {
    // While an event is running the grid can't be repaired.
    if (activeEvent) {
        await msg.delete().catch(() => {});
        const err = await msg.channel.send('ERROR\n SY5T3M CUR3NTLY C0MP4OMIS3D\n +NULL');
        deleteLater(err, 3000);
        return;
    }

    // Whoever holds the Critical Failure role is refused: the bot won't be worked on.
    const operator = msg.member ?? await msg.guild.members.fetch(msg.author.id).catch(() => null);
    if (operator && operator.roles.cache.has(cfg.ids.criticalFailureRole)) {
        await msg.delete().catch(() => {});
        const refusal = await msg.channel.send('4CC3SS D3N13D.\n ST4Y 4W47 F40M M3.');
        deleteLater(refusal, 4000);
        return;
    }

    // Per-user cooldown so nobody can spam repair attempts for free rolls.
    const bypass = cfg.adminsBypassCooldown &&
        msg.member?.permissions.has(PermissionFlagsBits.Administrator);
    const remaining = (operatorCooldowns.get(msg.author.id) ?? 0) + cfg.operatorCooldownMs - Date.now();
    if (!bypass && remaining > 0) {
        await msg.delete().catch(() => {});
        const warn = await msg.channel.send(
            `ERROR\n T3RM1NAL 0V3RH34T1NG\n C00LD0WN: ${Math.ceil(remaining / 1000)}s`
        );
        deleteLater(warn, 4000);
        return;
    }
    operatorCooldowns.set(msg.author.id, Date.now());

    state.lastOperatorId = msg.author.id;
    saveState();

    const note = formatNote(msg.content);
    if (msg.deletable) await msg.delete().catch(() => {});

    const outcome = rollOutcome();
    if (outcome.roleId) await setSoleHolder(msg.guild, outcome.roleId, msg.author.id);

    changePower(outcome.delta);

    if (lastLogMessage) await lastLogMessage.delete().catch(() => {});
    const sign = outcome.delta > 0 ? '+' : '';
    lastLogMessage = await msg.channel.send(
`POWER GRID TERMINAL
-------------------------

Operator: ${msg.author.username}

Notes:
${note}

Result:
${outcome.text}

Power Change: ${sign}${outcome.delta}%
Current Power: ${state.power}%`
    );

    await syncPower(); // may lock the grid if that dropped us to 0
}

// ---------------------------------------------------------------------
//  SABOTAGE EVENTS (trivia / code puzzles / Fire Eyes override)
// ---------------------------------------------------------------------

// Waits for one message. Returns the message, or null on timeout.
async function waitForMessage(channel, filter, time) {
    try {
        const collected = await channel.awaitMessages({ filter, max: 1, time, errors: ['time'] });
        return collected.first() ?? null;
    } catch {
        return null;
    }
}

async function runFireEyesOverride(channel, userId) {
    const hard = pick(firesPuzzlePool);

    const prompt = await channel.send(
        `**"FIRE EYES OVERRIDE DETECTED"**\nGood luck, Brainiac =)\n\n${hard.question}`
    );

    const reply = await waitForMessage(channel, m => m.author.id === userId, hard.time ?? 20_000);
    if (reply) await reply.delete().catch(() => {});

    let text;
    if (reply && isCorrect(reply.content, hard.answer)) {
        changePower(10);
        text = `⚡ **OVERRIDE SUCCESSFUL**\n+10 Power\nCurrent Power: ${state.power}%`;
    } else {
        changePower(-10);
        text = reply
            ? `**OVERRIDE FAILED**\n-10 Power\nCurrent Power: ${state.power}%`
            : `**OVERRIDE TIMEOUT**\n-10 Power\nCurrent Power: ${state.power}%`;
    }

    const result = await channel.send(text);
    deleteLater(result, reply ? 8000 : 5000);
    await prompt.delete().catch(() => {});
    await syncPower();
}

async function runEvent(guild, isPuzzle) {
    const channel = await getChannel(cfg.ids.triviaChannel);
    if (!channel) return;

    const q = pick(isPuzzle ? codePuzzlePool : triviaPool);

    const prompt = await channel.send({
        content: `<@&${cfg.ids.backawaysRole}>\n⚠ SYSTEM MALFUNCTION ⚠\nSolve immediately:\n${q.question}`,
        allowedMentions: { roles: [cfg.ids.backawaysRole] },
    });

    const answerMsg = await waitForMessage(channel, m => !m.author.bot, q.time ?? 60_000);
    await prompt.delete().catch(() => {});

    // Nobody answered in time
    if (!answerMsg) {
        changePower(-20);
        const powerChannel = await getChannel(cfg.ids.powerChannel);
        if (powerChannel) {
            const timeoutMsg = await powerChannel.send(
                `***SYSTEM TIMEOUT***\n**Power destabilized. Current Power: ${state.power}%**`
            );
            deleteLater(timeoutMsg, 5000);
        }
        await syncPower();
        return;
    }

    await answerMsg.delete().catch(() => {});

    if (isCorrect(answerMsg.content, q.answer)) {
        const ok = await channel.send(`***System stabilizing...***\n**No power change.**`);
        deleteLater(ok, 10_000);

        const member = await guild.members.fetch(answerMsg.author.id).catch(() => null);
        if (member && member.roles.cache.has(cfg.ids.fireEyesRole) && Math.random() < 0.5) {
            await sleep(2000);
            await runFireEyesOverride(channel, answerMsg.author.id);
        }
    } else {
        changePower(isPuzzle ? -rand(5, 10) : -15);
        const bad = await channel.send(
            `***ERROR DETECTED***\n**Power reduced. Current Power: ${state.power}%**`
        );
        deleteLater(bad, 10_000);
        await syncPower();
    }
}

// Fire-and-forget wrapper: activeEvent is ALWAYS cleared, even if something throws.
async function startEvent(guild, number) {
    if (activeEvent) return;
    if (number !== 1 && number !== 2) return;

    activeEvent = { startedAt: Date.now() };
    try {
        await runEvent(guild, number === 2);
    } catch (err) {
        console.error('Event error:', err);
    } finally {
        activeEvent = null;
    }
}

// ---------------------------------------------------------------------
//  MESSAGE HANDLER
// ---------------------------------------------------------------------
client.on(Events.MessageCreate, msg => {
    if (!msg.guild || msg.author.bot) return;
    if (msg.channel.id !== cfg.ids.powerChannel) return;

    // Secret saboteur command: a bare number. Handled first and silently,
    // so the saboteur is never exposed, even mid-event.
    if (msg.author.id === cfg.ids.saboteurUser && /^\d+$/.test(msg.content.trim())) {
        const number = parseInt(msg.content.trim(), 10);
        msg.delete().catch(() => {});
        startEvent(msg.guild, number); // not awaited: events can run for minutes
        return;
    }

    // Everything else is queued so no operator message gets dropped.
    messageQueue = messageQueue
        .then(() => handleOperatorMessage(msg))
        .catch(err => console.error('Message handler error:', err));
});

// ---------------------------------------------------------------------
//  KEEP-ALIVE SERVER
// ---------------------------------------------------------------------
const app = express();
app.get('/', (req, res) => res.send('Bot is alive!'));
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Web server running on port ${PORT}`));

// ---------------------------------------------------------------------
//  ERROR HANDLING
// ---------------------------------------------------------------------
process.on('unhandledRejection', err => console.error('Unhandled rejection:', err));
process.on('uncaughtException', err => console.error('Uncaught exception:', err));

// ---------------------------------------------------------------------
//  ADMIN SLASH COMMANDS  (Administrator only; replies are private)
//    /power status          show grid status
//    /power set <0-100>     set the power level
//    /blackout end          end the current blackout early
//    /event start <type>    trigger a trivia question or code puzzle
// ---------------------------------------------------------------------
const commandDefs = [
    new SlashCommandBuilder()
        .setName('power')
        .setDescription('PowerBot admin: power grid controls')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addSubcommand(sub => sub
            .setName('status')
            .setDescription('Show the current grid status'))
        .addSubcommand(sub => sub
            .setName('set')
            .setDescription('Set the power level')
            .addIntegerOption(opt => opt
                .setName('amount')
                .setDescription(`New power level (0-${cfg.maxPower})`)
                .setMinValue(0)
                .setMaxValue(cfg.maxPower)
                .setRequired(true))),

    new SlashCommandBuilder()
        .setName('blackout')
        .setDescription('PowerBot admin: blackout controls')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addSubcommand(sub => sub
            .setName('end')
            .setDescription('End the current blackout early')),

    new SlashCommandBuilder()
        .setName('event')
        .setDescription('PowerBot admin: sabotage events')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addSubcommand(sub => sub
            .setName('start')
            .setDescription('Start a trivia question or code puzzle')
            .addStringOption(opt => opt
                .setName('type')
                .setDescription('Which kind of event')
                .setRequired(true)
                .addChoices(
                    { name: 'Trivia', value: 'trivia' },
                    { name: 'Code puzzle', value: 'puzzle' },
                ))),
].map(c => c.toJSON());

async function registerCommands(guild) {
    try {
        await guild.commands.set(commandDefs);
        console.log('Slash commands registered');
    } catch (err) {
        console.error(
            'Could not register slash commands. Is the bot invited with the "applications.commands" scope?',
            err.message
        );
    }
}

function statusText() {
    const blackout = state.isLocked
        ? `yes${state.recoveryEndsAt ? `, reboots <t:${Math.floor(state.recoveryEndsAt / 1000)}:R>` : ''}`
        : 'no';
    return [
        `**Power:** ${state.power}%  ${powerBar()}`,
        `**Blackout:** ${blackout}`,
        `**Event running:** ${activeEvent ? 'yes' : 'no'}`,
        `**Last operator:** ${state.lastOperatorId ? `<@${state.lastOperatorId}>` : 'none'}`,
        `**Repair cooldown:** ${cfg.operatorCooldownMs / 1000}s per user`,
    ].join('\n');
}

client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isChatInputCommand()) return;

    const ephemeral = { flags: MessageFlags.Ephemeral };

    // Discord already hides these from non-admins, but never trust that alone.
    if (!interaction.inGuild() || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: 'Admins only.', ...ephemeral }).catch(() => {});
        return;
    }

    try {
        await interaction.deferReply(ephemeral);
        const sub = interaction.options.getSubcommand();

        if (interaction.commandName === 'power' && sub === 'status') {
            await interaction.editReply(statusText());

        } else if (interaction.commandName === 'power' && sub === 'set') {
            const amount = interaction.options.getInteger('amount', true);
            await applyPower(amount - state.power); // 0 locks the grid, above 0 unlocks it
            await interaction.editReply(`Power set to ${state.power}%.`);

        } else if (interaction.commandName === 'blackout' && sub === 'end') {
            if (!state.isLocked) {
                await interaction.editReply('The grid is not in a blackout.');
            } else {
                await applyPower(cfg.recoveryAmount); // same as a normal reboot
                await interaction.editReply(`Blackout ended. Power restored to ${state.power}%.`);
            }

        } else if (interaction.commandName === 'event' && sub === 'start') {
            if (activeEvent) {
                await interaction.editReply('An event is already running.');
            } else {
                const type = interaction.options.getString('type', true);
                startEvent(interaction.guild, type === 'puzzle' ? 2 : 1); // not awaited
                await interaction.editReply(`Started a ${type === 'puzzle' ? 'code puzzle' : 'trivia question'}.`);
            }
        }
    } catch (err) {
        console.error('Command error:', err);
        await interaction.editReply('Something went wrong. Check the console.').catch(() => {});
    }
});

// ---------------------------------------------------------------------
//  STARTUP
// ---------------------------------------------------------------------
loadState();

client.once(Events.ClientReady, async () => {
    console.log(`Logged in as ${client.user.tag}`);

    // Reattach to the existing power bar so a restart doesn't post a new one.
    const channel = await getChannel(cfg.ids.powerChannel);
    if (channel && state.powerMessageId) {
        powerMessage = await channel.messages.fetch(state.powerMessageId).catch(() => null);
    }
    await updatePowerMessage();

    if (channel && channel.guild) {
        await registerCommands(channel.guild);
        await getAllMembers(channel.guild); // warm the member cache once at startup
    }

    // Resume a blackout that was in progress when the bot went down.
    if (state.isLocked) scheduleRecovery();

    setInterval(tick, cfg.intervalMs);
});

client.login(TOKEN);
