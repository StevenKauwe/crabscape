//! The whole simulation in one value: [`Sim`].
//!
//! A `Sim` holds the level, the tuning and every crab. It only changes when
//! you call [`Sim::tick`], and a tick always advances exactly [`STEP`]
//! seconds of game time. What the crabs do is decided only by the
//! [`Controls`] you hand it with [`Sim::set_controls`]: no clocks, no
//! randomness, no hidden state. So the same controls, tick for tick, always
//! give exactly the same result. That is what makes replays and the headless
//! tests possible.
//!
//! Who calls `tick`:
//! - the game, as many times per frame as real time needs (`src/player.rs`),
//! - the headless runner (`cargo crabsim`), as fast as the computer can,
//! - the tests, the same way.

pub mod cell_session;
#[path = "cues.rs"]
pub mod cues;
#[path = "economy/sim.rs"]
mod econ;
pub mod regions;

#[path = "watcher.rs"]
pub mod watcher;
use bevy_math::{Rect, Vec2};
use serde::Serialize;

use crate::combat::{self, Fighter, Hit, Outcome, Source};
use crate::craft::Stash;
use crate::economy::Item;
use crate::enemy::{self, Enemy, Kind};
use crate::feel::Feel;
use crate::hash::fnv1a;
use crate::home::{self, Shelter};
use crate::level::{EGG_RADIUS, Level, Place};
use crate::memory::Memory;
use crate::net::{self, CrabState, Msg, Net, Outgoing, To};
use crate::physics::{Carry, Controls, Mover, STEP, StepEvents, TICKS_PER_SECOND};
use crate::replay::Recorder;
use crate::rng::Rng;
use crate::shared::{self, OwnWorld, Shared, Thing};
use crate::skills::Skill;
use crate::tuning::Tuning;

#[path = "strain.rs"]
pub(crate) mod strain;

/// Identifies a player. Only one exists for now, but co-op will add more.
#[derive(
    Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, serde::Serialize, serde::Deserialize,
)]
#[cfg_attr(feature = "bevy", derive(bevy_ecs::component::Component))]
pub struct PlayerId(pub u32);

/// Provenance of the vent meal through ordinary clam carrying and cast-offs.
#[derive(Clone, Copy, Debug, Default, PartialEq, serde::Serialize, serde::Deserialize)]
pub enum DeepFood {
    #[default]
    Available,
    Carried(usize),
    Dropped(usize),
    Stored,
    Eaten,
}

/// One crab inside the simulation.
#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct SimCrab {
    pub id: PlayerId,
    /// Pressure's body cue, independent of movement and combat.
    #[serde(default)]
    pub strain: f32,
    /// Fine shell cracks retained until the next moult, at most eight.
    #[serde(default)]
    pub scars: u8,
    /// Lowest adapted world y (more negative means deeper).
    #[serde(default = "strain::starting_depth")]
    pub adapted_depth: f32,
    /// Runs on another player's device (co-op): never stepped here, only set
    /// from its updates (see [`crate::net`]).
    pub remote: bool,
    /// Position, velocity, timers.
    pub mover: Mover,
    /// Where the crab was before the latest tick (the game draws part-way
    /// between this and `mover.pos`).
    pub prev_pos: Vec2,
    /// The controls the next tick will use.
    pub controls: Controls,
    /// Current interruptible eating action.
    pub eating: crate::prepared_food::Eating,
    /// What happened during the latest tick.
    pub events: StepEvents,
    /// Bounded durable idempotence receipts for salvage grants.
    #[serde(default)]
    pub salvage_receipts: Vec<crate::salvage::ClaimId>,
    /// Unresolved durable receipts for renewable Canyon generations.
    pub drift_receipts: Vec<crate::canyon_drift::run::DriftClaimId>,
    /// Private persistent identity for rejoining pending salvage claims.
    #[serde(default)]
    pub salvage_identity: u64,
    #[serde(default)]
    pub royal: crate::royal::Progress,
    /// Its Plunge: dig counter, ride phase, once-only flags.
    #[serde(default)]
    pub plunge: crate::plunge::Plunge,
    #[serde(default)]
    pub bell_run: Option<crate::royal::BellRun>,
    #[serde(default)]
    pub research_ticket: Option<u64>,
    // What unlocks progression is each crab's own (`crate::shared`): it
    // takes its own wherever it is.
    /// Which of the level's eggs this crab has eaten (each crab finds its own).
    pub eaten: Vec<bool>,
    /// Which of the level's bacteria patches this crab has taken a lump of.
    pub cultures_taken: Vec<bool>,
    /// Which of the level's clues this crab has found.
    pub clues_found: Vec<bool>,
    /// Which of the level's shed teeth this crab has taken.
    pub teeth_taken: Vec<bool>,
    /// Which of the level's glass sponges it took (each once).
    pub sponges_taken: Vec<bool>,
    /// Clams stored in the larder at home (it stays there through death).
    pub larder: u32,
    /// The vent meal's identity, independent of ordinary recipe ingredients.
    #[serde(default)]
    pub deep_food: DeepFood,
    /// Shell grit built into its home so far (it grows in stages: see
    /// [`SimCrab::home_stage`]).
    pub home_grit: u32,
    /// Health, poise and claw swings.
    pub fighter: Fighter,
    /// What it has seen and remembers: its own map of the level.
    pub memory: Memory,
    /// Its cast-off shells, each where it died carrying something
    /// (`docs/design/world.md`, Death): touch one to take its load back.
    pub cast_offs: Vec<CastOff>,
    /// Which common materials this crab automatically picks up.
    pub pickup: PickupPreferences,
    /// What it keeps at its workbench at home to make things from (see
    /// [`crate::craft`]); it stays there through death, like the larder.
    pub stash: Stash,
    /// Its skills, tools, gear, stations and beds (see [`crate::economy`]).
    #[serde(default)]
    pub econ: crate::economy::Economy,
    /// The gather in progress (see [`crate::economy::gather`]).
    #[serde(default)]
    pub gather: crate::economy::gather::GatherProgress,
    /// Where it dug lately, for Excavating experience (carried in
    /// checkpoints so a co-op authority hand-off replays it exactly).
    #[serde(default)]
    pub(crate) dig: econ::DigLedger,
    /// Events from between ticks (a hit from outside, a moult, something
    /// made), added to the next tick's.
    pub(crate) pending: StepEvents,
    /// Ticks tucked in so far (0 when not).
    resting: u32,
    /// Where it wakes after dying: the last crevice it rested in (its index
    /// in [`Level::crevices`]), or home (None) if it rested at home since,
    /// or never rested out in the level.
    pub wakes_at: Option<usize>,
    /// The rest points it has reached, by name (home is always reached; see
    /// [`crate::rest_points`]). Dying wakes it at the nearest of them.
    #[serde(default)]
    pub reached: Vec<String>,
}

impl SimCrab {
    /// How far its home has grown (0: the borrowed shell as found, up to
    /// the number of stages).
    pub fn home_stage(&self, t: &Tuning) -> u32 {
        t.build.stage(self.home_grit)
    }

    /// How many clams its larder holds (more once the home has grown).
    pub fn larder_holds(&self, t: &Tuning) -> u32 {
        larder_holds(self.home_stage(t), t)
    }

    /// Start counting its rest afresh (it was put somewhere new).
    pub(crate) fn reset_rest(&mut self) {
        self.resting = 0;
    }
}

/// The shell a crab leaves where it died, holding what it carried: it wakes
/// (at home, or in the last crevice it rested in) without it and has to go
/// back for it.
#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct CastOff {
    pub pos: Vec2,
    pub carrying: Carry,
    /// A deliberate drop cannot be picked up until its owner moves away.
    #[serde(default = "legacy_cast_off_recoverable")]
    pub recoverable: bool,
}

// Before deliberate drops existed, every cast-off could be reclaimed immediately.
fn legacy_cast_off_recoverable() -> bool {
    true
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct PickupPreferences {
    pub clams: bool,
    pub grit: bool,
}

/// A deliberate inventory choice, recorded alongside other game actions.
#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub enum ShellAction {
    ToggleClams,
    ToggleGrit,
    Drop(usize),
    DropBack,
    ToggleLantern,
}

impl Default for PickupPreferences {
    fn default() -> Self {
        Self {
            clams: true,
            grit: true,
        }
    }
}

impl PickupPreferences {
    fn accepts(self, carry: Carry) -> bool {
        match carry {
            Carry::Clam => self.clams,
            Carry::Grit => self.grit,
            _ => true,
        }
    }
}

/// The game world, as far as the rules are concerned. (In the game it is a
/// Bevy *resource*; the drawing reads it, but only the `simulate` system
/// changes it.)
#[derive(Clone, Debug)]
#[cfg_attr(feature = "bevy", derive(bevy_ecs::resource::Resource))]
pub struct Sim {
    sound_cues: cues::Cues,
    watchers: watcher::Watchers,
    pub tuning: Tuning,
    /// The feel preset the tuning came from (see [`Sim::set_feel`]).
    feel: Feel,
    pub level: Level,
    /// The level's rest points, derived once (see [`Sim::rest_points`]).
    rest: Vec<crate::level::rest::RestPoint>,
    /// What lies in the world for everyone: clams, shell grit, bodies (see
    /// [`crate::shared`]). Ghost nets and brittle rock are in the level.
    pub shared: Shared,
    /// The gathering nodes in the level (`shared.nodes[i]` is the state of
    /// `placed_nodes[i]`), placed when the world is made.
    placed_nodes: Vec<crate::economy::PlacedNode>,
    /// Bounded authored shellwash site, present in cellular worlds.
    pub salvage: Option<crate::salvage::Shellwash>,
    /// Fixed-capacity renewable Canyon Drift anchor.
    pub canyon: Option<crate::canyon_drift::run::CanyonRun>,
    /// How many ticks have run.
    tick: u64,
    /// Every crab, always in the order they were added (so every run loops
    /// over them in the same order).
    crabs: Vec<SimCrab>,
    /// Writes down the controls of player 0, if a recording is running.
    recorder: Option<Recorder>,
    /// Every enemy, stepped in this order after the crabs.
    enemies: Vec<Enemy>,
    next_enemy: u32,
    /// Disposable stage snapshots, cleared after each tick; never hashed or saved.
    ownership_scratch: Vec<bool>,
    /// The only randomness allowed: seeded, part of the state hash.
    rng: Rng,
    /// Independent NPC streams retained when a regional session returns to solo.
    owned_rng: Option<std::collections::BTreeMap<u32, Rng>>,
    /// This device's part in a co-op game (none in solo play).
    net: Option<Net>,
    empty_shared_base: Option<u64>,
    /// The bone hall's haze, found once (derived; never hashed).
    bone_hall: crate::bone_hall::Cache,
}

/// The seed every world starts with (a replay therefore needs no seed).
pub const SEED: u64 = 0x00c0_ffee_c4ab_5eed;

/// A crab that has just dug the Silt Galleries' plug open from below climbs
/// out through it: it stands on the shelf at the hole's nearer rim, just
/// clear of the opening (#750: holding dig there used to drop it back down
/// the shaft).
pub(crate) fn haul_out_of_plug(m: &mut Mover, level: &Level, t: &Tuning) {
    let plug = crate::level::silt_galleries::PLUG;
    let half = m.half_width(t);
    let x = if m.pos.x < plug.center().x {
        plug.min.x - half - 24.0
    } else {
        plug.max.x + half + 24.0
    };
    let Some(ground) = level.ground_below(Vec2::new(x, plug.max.y + 200.0)) else {
        return;
    };
    m.pos = Vec2::new(x, ground);
    m.vel = Vec2::ZERO;
    m.grounded = true;
    m.climbing = false;
}

#[cfg(test)]
thread_local! {
    static STATE_HASH_CALLS: std::cell::Cell<u32> = const { std::cell::Cell::new(0) };
}

impl Sim {
    /// Change a local crab's collection preferences or put one shell item
    /// down. Dropped items remain that crab's recoverable property.
    pub fn shell_action(&mut self, id: PlayerId, action: ShellAction) -> bool {
        let Some(crab) = self
            .crabs
            .iter_mut()
            .find(|c| c.id == id && !c.remote && c.fighter.dead.is_none())
        else {
            return false;
        };
        match action {
            ShellAction::ToggleLantern => crab.mover.lantern_dim = !crab.mover.lantern_dim,
            ShellAction::ToggleClams => crab.pickup.clams = !crab.pickup.clams,
            ShellAction::ToggleGrit => crab.pickup.grit = !crab.pickup.grit,
            ShellAction::Drop(index) => {
                if index >= crab.mover.clinging.len() || crab.cast_offs.len() >= 4096 {
                    return false;
                }
                let carrying = crab.mover.clinging.remove(index);
                if let DeepFood::Carried(slot) = crab.deep_food {
                    if slot == index {
                        crab.deep_food = DeepFood::Dropped(crab.cast_offs.len());
                    } else if slot > index {
                        crab.deep_food = DeepFood::Carried(slot - 1);
                    }
                }
                crab.cast_offs.push(CastOff {
                    pos: crab.mover.pos,
                    carrying,
                    recoverable: false,
                });
            }
            ShellAction::DropBack => {
                if crab.cast_offs.len() >= 4096 {
                    return false;
                }
                let Some(carrying) = crab.mover.carrying.take() else {
                    return false;
                };
                crab.cast_offs.push(CastOff {
                    pos: crab.mover.pos,
                    carrying,
                    recoverable: false,
                });
            }
        }
        if let Some(recorder) = &mut self.recorder {
            recorder.note_shell_action(self.tick, action);
        }
        true
    }
    /// A shared input stream supersedes the single-player recorder.
    pub fn stop_recording(&mut self) {
        self.recorder = None;
    }
    /// Install validated saved terrain and its simulation clock before the
    /// player or creatures are spawned. A running simulation cannot safely
    /// swap its underlying world out from under its entities.
    pub fn restore_cellular_terrain(
        &mut self,
        terrain: crate::underwater::World,
        tick: u64,
    ) -> bool {
        if self.tick != 0
            || !self.crabs.is_empty()
            || !self.enemies.is_empty()
            || !terrain.is_game_world()
            || tick > u64::MAX - 1_000_000
        {
            return false;
        }
        self.enable_underwater_cells();
        self.level.cells = Some(terrain);
        crate::economy::place::anchor_nodes(&self.level, &mut self.placed_nodes);
        self.tick = tick;
        true
    }

    /// Enable the draft's single-player material experiment in the opening area.
    pub fn enable_underwater_cells(&mut self) {
        if self.level.cells.is_some() {
            return;
        }
        self.level.cells = Some(crate::underwater::World::from_level_settled(&self.level));
        if !crate::underwater::settled_seed::available(&self.level)
            && let Some(cells) = &mut self.level.cells
        {
            cells.seed_shellwash_site();
            cells.seed_shallow_shortcut();
        }
        crate::economy::place::anchor_nodes(&self.level, &mut self.placed_nodes);
        self.salvage = Some(crate::salvage::Shellwash::default());
        self.canyon = Some(crate::canyon_drift::run::CanyonRun::new(0));
        // A larger individual reads clearly against the player crab; keep
        // its hurtbox and bite aligned with the scaled puppet.
        Self::scale_experimental_moray(&mut self.tuning);
        for crab in &mut self.crabs {
            let pos = Self::surface_spawn(&self.level, &self.tuning, crab.mover.pos);
            crab.mover.pos = pos;
            crab.prev_pos = pos;
        }
        let root_floor = self.level.floor_height(280.0);
        if let Some(kelp) = self.level.climbs.first_mut() {
            kelp.x = 280.0;
            kelp.bottom = root_floor;
            kelp.top = crate::level::WATER_SURFACE_Y - 20.0;
        }
    }
    /// An empty world: no crabs yet.
    pub fn new(tuning: Tuning, level: Level) -> Self {
        Self {
            tuning,
            feel: Feel::default(),
            sound_cues: cues::Cues::default(),
            watchers: watcher::Watchers::default(),
            shared: Shared::new(&level),
            placed_nodes: crate::economy::place::nodes(&level),
            salvage: None,
            canyon: None,
            rest: level.rest_points(),
            level,
            tick: 0,
            crabs: Vec::new(),
            recorder: None,
            enemies: Vec::new(),
            next_enemy: 0,
            ownership_scratch: Vec::new(),
            rng: Rng::new(SEED),
            owned_rng: None,
            net: None,
            empty_shared_base: None,
            bone_hall: Default::default(),
        }
    }

    /// The level's rest points: home, crevices, entrances and boss doors.
    pub fn rest_points(&self) -> &[crate::level::rest::RestPoint] {
        &self.rest
    }

    /// Derive the rest points again (after the level was swapped).
    pub fn refresh_rest_points(&mut self) {
        self.rest = self.level.rest_points();
    }

    /// The usual setup: the test level, default tuning, one crab (player 0)
    /// standing at `start`.
    pub fn with_one_crab(start: Vec2) -> Self {
        let mut sim = Self::new(Tuning::default(), Level::test_level());
        sim.add_crab(PlayerId(0), start);
        sim
    }

    /// Capture at most four independently keyed salvage records.
    pub fn salvage_records(&self) -> Vec<crate::salvage::SalvageRegionRecord> {
        self.salvage
            .as_ref()
            .map_or_else(Vec::new, |site| site.records())
    }

    /// Assemble one canonical save view without granting archive copies
    /// authority while a region lease still owns the corresponding object.
    pub fn combined_salvage_records(
        &self,
        sources: &[&Sim],
    ) -> Option<Vec<crate::salvage::SalvageRegionRecord>> {
        let mut combined = crate::salvage::Shellwash {
            has_find: false,
            has_valve: false,
            has_fragments: [false; 2],
            ..Default::default()
        };
        let mut world_id = None;
        for sim in std::iter::once(self).chain(sources.iter().copied()) {
            if let Some(site) = &sim.salvage {
                if site.has_find || site.has_valve || site.has_fragments.iter().any(|owned| *owned)
                {
                    if world_id.is_some_and(|id| id != site.world_id) {
                        return None;
                    }
                    world_id = Some(site.world_id);
                }
                if site.has_find {
                    if combined.has_find {
                        return None;
                    }
                    combined.install_find(site.find_record());
                }
                if site.has_valve {
                    if combined.has_valve {
                        return None;
                    }
                    combined.install_valve(site.valve_record());
                }
                for i in 0..2 {
                    if site.has_fragments[i] {
                        if combined.has_fragments[i] {
                            return None;
                        }
                        combined.install_fragment(site.fragment_record(i));
                    }
                }
            }
        }
        let records = combined.records();
        crate::salvage::valid_records(&records).then_some(records)
    }

    /// Install complete checked records before exposing a restored world.
    pub fn restore_salvage_records(
        &mut self,
        records: Vec<crate::salvage::SalvageRegionRecord>,
    ) -> bool {
        if self.level.cells.is_none() || !crate::salvage::valid_records(&records) {
            return false;
        }
        let mut site = crate::salvage::Shellwash {
            has_find: false,
            has_valve: false,
            has_fragments: [false; 2],
            ..Default::default()
        };
        for record in records {
            if let Some(find) = record.find {
                if site.has_find {
                    return false;
                }
                site.install_find(find);
            }
            if let Some(valve) = record.valve {
                if site.has_valve {
                    return false;
                }
                site.install_valve(valve);
            }
            for fragment in record.fragments.into_iter().flatten() {
                let i = usize::from(fragment.index);
                if i >= 2 || site.has_fragments[i] {
                    return false;
                }
                site.install_fragment(fragment);
            }
        }
        if !site.has_find || !site.has_valve || site.has_fragments != [true, true] {
            return false;
        }
        self.salvage = Some(site);
        true
    }

    /// Capture the fixed Canyon component records at their physical pages.
    pub fn canyon_records(&self) -> Vec<crate::canyon_drift::record::CanyonRegionRecord> {
        self.canyon
            .as_ref()
            .map_or_else(Vec::new, |run| run.records())
    }

    /// Assemble one complete Canyon view from the archive and active regions.
    pub fn combined_canyon_records(
        &self,
        sources: &[&Sim],
    ) -> Option<Vec<crate::canyon_drift::record::CanyonRegionRecord>> {
        let mut combined: Option<crate::canyon_drift::run::CanyonRun> = None;
        for sim in std::iter::once(self).chain(sources.iter().copied()) {
            if let Some(source) = &sim.canyon {
                if let Some(dest) = &mut combined {
                    if !dest.absorb(source) {
                        return None;
                    }
                } else {
                    combined = Some(source.clone());
                }
            }
        }
        let run = combined?;
        if !run.complete() {
            return None;
        }
        Some(run.records())
    }

    /// Install complete checked Canyon records before exposing a restored world.
    pub fn restore_canyon_records(
        &mut self,
        records: Vec<crate::canyon_drift::record::CanyonRegionRecord>,
    ) -> bool {
        if self.level.cells.is_none() {
            return false;
        }
        let Some(run) = crate::canyon_drift::run::CanyonRun::from_records(&records) else {
            return false;
        };
        if self
            .salvage
            .as_ref()
            .is_some_and(|site| site.world_id != run.world_id)
        {
            return false;
        }
        self.canyon = Some(run);
        true
    }

    /// Apply a contextual salvage command for an actor owned by this sim.
    /// Call through the session's ordered action stream in co-op.
    pub fn salvage_action(&mut self, id: PlayerId, action: crate::salvage::SalvageAction) -> bool {
        let applied = self.apply_salvage_action(id, action);
        if applied
            && id == PlayerId(0)
            && let Some(rec) = &mut self.recorder
        {
            rec.note_salvage_action(self.tick, action);
        }
        applied
    }

    fn apply_salvage_action(
        &mut self,
        id: PlayerId,
        action: crate::salvage::SalvageAction,
    ) -> bool {
        use crate::salvage::SalvageAction;
        let Some(crab) = self
            .crabs
            .iter()
            .find(|c| c.id == id && !c.remote && c.fighter.dead.is_none())
        else {
            return false;
        };
        let from = crab.mover.pos + Vec2::Y * (crab.mover.height(&self.tuning) * 0.5);
        let room = crab.mover.carrying.is_none()
            && self.salvage.as_ref().is_none_or(|site| {
                (!site.has_find || site.phase != crate::salvage::FindPhase::Carried(id))
                    && (!site.has_valve
                        || site.valve_phase != crate::salvage::ValvePhase::Carried(id))
            });
        let small_room = crab.mover.clinging.len() < crab.mover.carries(&self.tuning)
            && crab.salvage_receipts.len() < 32;
        let recipient_identity = crab.salvage_identity;
        let at_home =
            crab.mover.tucked_in() && self.level.place_at(crab.mover.pos) == Some(Place::Home);
        let clear = match action {
            SalvageAction::PlaceValve(at) => {
                self.level.place_at(at).is_none()
                    && self.crabs.iter().all(|c| {
                        (c.mover.pos.x - at.x).abs() > c.mover.half_width(&self.tuning) + 20.0
                            || (c.mover.pos.y - at.y).abs() > c.mover.height(&self.tuning)
                    })
            }
            _ => true,
        };
        if let SalvageAction::OfferFragment(index, claim_id) = action {
            if self.crabs.len() > 1 && id != PlayerId(0) {
                return false;
            }
            let Some(site) = &mut self.salvage else {
                return false;
            };
            let Some(Some(claim)) = site.claims.get_mut(usize::from(index)) else {
                return false;
            };
            if !site.has_fragments[usize::from(index)]
                || claim.id != claim_id
                || claim.phase != crate::salvage::ClaimPhase::Requested
            {
                return false;
            }
            claim.phase = crate::salvage::ClaimPhase::Offered;
            site.fragment_revisions[usize::from(index)] =
                site.fragment_revisions[usize::from(index)].saturating_add(1);
            return true;
        }
        if let SalvageAction::GrantFragment(index, claim_id) = action {
            let Some(claim) = self
                .salvage
                .as_ref()
                .and_then(|s| {
                    s.has_fragments
                        .get(usize::from(index))
                        .filter(|owned| **owned)
                        .and_then(|_| s.claims.get(usize::from(index)))
                })
                .copied()
                .flatten()
            else {
                return false;
            };
            if claim.id != claim_id
                || claim.recipient != id
                || claim.recipient_identity != recipient_identity
                || claim.phase != crate::salvage::ClaimPhase::Offered
            {
                return false;
            }
            let Some(crab) = self.crabs.iter_mut().find(|c| c.id == id && !c.remote) else {
                return false;
            };
            if crab.salvage_receipts.contains(&claim_id) {
                return true;
            }
            if crab.salvage_receipts.len() >= 32
                || crab.mover.clinging.len() >= crab.mover.carries(&self.tuning)
            {
                return false;
            }
            crab.mover.clinging.push(Carry::Grit);
            crab.salvage_receipts.push(claim_id);
            return true;
        }
        if let SalvageAction::FinalizeFragment(index, claim_id) = action {
            let Some(site) = &mut self.salvage else {
                return false;
            };
            let Some(Some(claim)) = site.claims.get_mut(usize::from(index)) else {
                return false;
            };
            if !site.has_fragments[usize::from(index)]
                || claim.id != claim_id
                || claim.recipient != id
                || claim.recipient_identity != recipient_identity
                || claim.phase != crate::salvage::ClaimPhase::Offered
            {
                return false;
            }
            claim.phase = crate::salvage::ClaimPhase::Finalized;
            site.fragment_revisions[usize::from(index)] =
                site.fragment_revisions[usize::from(index)].saturating_add(1);
            return true;
        }
        if let SalvageAction::TakeFragment(index) = action {
            return if let (Some(cells), Some(site)) = (&self.level.cells, &mut self.salvage) {
                site.request_fragment(
                    cells,
                    usize::from(index),
                    from,
                    id,
                    recipient_identity,
                    small_room,
                )
            } else {
                false
            };
        }
        let (Some(cells), Some(site)) = (&self.level.cells, &mut self.salvage) else {
            return false;
        };
        match action {
            SalvageAction::Take => site.take(cells, id, recipient_identity, from, room),
            SalvageAction::DropShell => site.drop_carried(id, from),
            SalvageAction::DropValve => site.drop_valve(id, from),
            SalvageAction::TakeFragment(_)
            | SalvageAction::OfferFragment(..)
            | SalvageAction::GrantFragment(..)
            | SalvageAction::FinalizeFragment(..) => false,
            SalvageAction::Crush => site.crush(cells, from),
            SalvageAction::LiftValve => site.lift_valve(id, recipient_identity, from, room),
            SalvageAction::PlaceValve(at) => site.place_valve(cells, id, from, at, clear),
            SalvageAction::Display => site.display(id, at_home),
            SalvageAction::RetrieveDisplay => {
                site.retrieve_display(id, recipient_identity, at_home, room)
            }
        }
    }

    /// Ordered Canyon interactions. The device holding a crab alone mutates
    /// its inventory; shared slot ownership stays with the regional owner.
    pub fn canyon_action(
        &mut self,
        id: PlayerId,
        action: crate::canyon_drift::CanyonAction,
    ) -> bool {
        let applied = self.apply_canyon_action(id, action);
        if applied
            && id == PlayerId(0)
            && let Some(rec) = &mut self.recorder
        {
            rec.note_canyon_action(self.tick, action);
        }
        applied
    }

    fn apply_canyon_action(
        &mut self,
        id: PlayerId,
        action: crate::canyon_drift::CanyonAction,
    ) -> bool {
        use crate::canyon_drift::{
            CanyonAction, DriftProfile,
            run::{GrantPhase, SlotPhase},
        };
        let Some(crab) = self
            .crabs
            .iter()
            .find(|c| c.id == id && !c.remote && c.fighter.dead.is_none())
        else {
            return false;
        };
        let identity = crab.salvage_identity;
        let from = crab.mover.pos + Vec2::Y * (crab.mover.height(&self.tuning) * 0.5);
        let small_room = crab.mover.clinging.len() < crab.mover.carries(&self.tuning)
            && crab.drift_receipts.len() < 32;
        let big_room = crab.mover.carrying.is_none() && self.salvage.as_ref().is_none_or(|site| {
            (!site.has_find || site.phase != crate::salvage::FindPhase::Carried(id))
                && (!site.has_valve || site.valve_phase != crate::salvage::ValvePhase::Carried(id))
        }) && self.canyon.as_ref().is_none_or(|run| {
            (!run.has_catcher || !matches!(run.catcher.phase, crate::canyon_drift::CatcherPhase::Carried(player, _) if player == id))
                && (!run.has_practice || !matches!(run.practice_phase, crate::canyon_drift::run::PracticePhase::Carried(player, _) if player == id))
        });
        let receipt_absent = match action {
            CanyonAction::AcknowledgeReceipt(claim) => !crab.drift_receipts.contains(&claim),
            _ => true,
        };
        if let CanyonAction::ForgetReceipt(proof) = action {
            let recorded = self
                .canyon
                .as_ref()
                .and_then(|run| {
                    let i = usize::from(proof.id.slot);
                    run.owned_slots
                        .get(i)
                        .filter(|owned| **owned)
                        .and_then(|_| run.slots.get(i))
                })
                .is_some_and(|slot| matches!(slot.phase, SlotPhase::Grant(g) if g == proof));
            if !recorded
                || proof.phase != GrantPhase::FinalizedSaved
                || proof.player != id
                || proof.identity != identity
            {
                return false;
            }
            let Some(crab) = self.crabs.iter_mut().find(|c| c.id == id && !c.remote) else {
                return false;
            };
            crab.drift_receipts.retain(|receipt| *receipt != proof.id);
            return true;
        }
        if let CanyonAction::Grant(claim_id) = action {
            let grant = self
                .canyon
                .as_ref()
                .and_then(|run| {
                    let i = usize::from(claim_id.slot);
                    run.owned_slots
                        .get(i)
                        .filter(|owned| **owned)
                        .and_then(|_| run.slots.get(i))
                })
                .and_then(|slot| {
                    if let SlotPhase::Grant(grant) = slot.phase {
                        Some(grant)
                    } else {
                        None
                    }
                });
            let Some(grant) = grant else {
                return false;
            };
            if grant.id != claim_id
                || grant.player != id
                || grant.identity != identity
                || grant.phase != GrantPhase::Offered
            {
                return false;
            }
            let Some(crab) = self.crabs.iter_mut().find(|c| c.id == id && !c.remote) else {
                return false;
            };
            if crab.drift_receipts.contains(&claim_id) {
                return true;
            }
            if !small_room {
                return false;
            }
            crab.mover.clinging.push(match grant.profile {
                DriftProfile::Flat => Carry::Valve,
                DriftProfile::Dense => Carry::Grit,
            });
            crab.drift_receipts.push(claim_id);
            return true;
        }
        let clear = if let CanyonAction::PlaceCatcher(at) = action {
            self.level.place_at(at).is_none()
                && self.crabs.iter().all(|c| {
                    (c.mover.pos.x - at.x).abs() > c.mover.half_width(&self.tuning) + 20.0
                        || (c.mover.pos.y - at.y).abs() > c.mover.height(&self.tuning)
                })
        } else {
            true
        };
        let Some(world) = &self.level.cells else {
            return false;
        };
        let Some(run) = &mut self.canyon else {
            return false;
        };
        let catcher_room = match run.catcher.contents {
            None => true,
            Some(i) if i < 2 => small_room,
            Some(_) => false,
        };
        match action {
            CanyonAction::LiftPractice => run.lift_practice(id, identity, from, big_room, world),
            CanyonAction::ReleasePractice => run.release_practice(from, world),
            CanyonAction::DropPractice => {
                let at = from + Vec2::Y * 16.0;
                world.contains_world(at.x, at.y)
                    && !world.game_solid(at.x - 4.0, at.y - 3.0, at.x + 4.0, at.y + 3.0)
                    && run.drop_practice(id, at)
            }
            CanyonAction::LiftCatcher => {
                run.lift_catcher(id, identity, from, big_room && catcher_room, world)
            }
            CanyonAction::DropCatcher => {
                let at = from + Vec2::Y * 16.0;
                world.contains_world(at.x, at.y)
                    && !world.game_solid(at.x - 20.0, at.y - 3.0, at.x + 20.0, at.y + 3.0)
                    && run.drop_catcher(id, at)
            }
            CanyonAction::PlaceCatcher(at) => run.place_catcher(id, from, at, clear, world),
            CanyonAction::ReleaseOutflow(index) => {
                run.release_outflow(usize::from(index), from, world)
            }
            CanyonAction::RetireOutflow(claim, revision) => {
                (self.crabs.len() <= 1 || id == PlayerId(0))
                    && run.retire_outflow_durable(claim, revision)
            }
            CanyonAction::Take(index) => run
                .request(usize::from(index), id, identity, from, small_room, world)
                .is_some(),
            CanyonAction::Offer(claim) => {
                (self.crabs.len() <= 1 || id == PlayerId(0)) && run.offer(claim)
            }
            CanyonAction::Finalize(claim) => run.finalize(claim, id, identity),
            CanyonAction::ConfirmFinalized(claim, revision) => {
                (self.crabs.len() <= 1 || id == PlayerId(0))
                    && run.confirm_finalized_save(claim, revision)
            }
            CanyonAction::AcknowledgeReceipt(claim) => {
                receipt_absent && run.acknowledge_retired_receipt(claim, id, identity)
            }
            CanyonAction::Retire(claim, revision) => {
                (self.crabs.len() <= 1 || id == PlayerId(0)) && run.retire_durable(claim, revision)
            }
            CanyonAction::Grant(_) | CanyonAction::ForgetReceipt(_) => false,
        }
    }

    /// Which feel preset the tuning came from ([`Feel::default`] unless
    /// [`Sim::set_feel`] was called).
    pub fn feel(&self) -> Feel {
        self.feel
    }

    /// Switch to a feel preset: its tuning replaces the current one from the
    /// next tick on. A running recording notes the switch, so the replay
    /// plays back with the same feel.
    pub fn set_feel(&mut self, feel: Feel) {
        self.feel = feel;
        self.tuning = feel.tuning();
        if self.level.cells.is_some() {
            Self::scale_experimental_moray(&mut self.tuning);
        }
        if let Some(rec) = &mut self.recorder {
            rec.note_feel(self.tick, feel);
        }
    }

    fn scale_experimental_moray(tuning: &mut Tuning) {
        let s = crate::tuning::SEA_MORAY_SCALE;
        tuning.moray.body.0 *= s;
        tuning.moray.body.1 *= s;
        tuning.moray.strike.height *= s;
        tuning.moray.strike.radius *= s;
        // The experimental eel swims out to its prey instead of stretching
        // an implausibly long head and neck from a fixed point.
        tuning.moray.approach_speed = 155.0;
        tuning.moray.notice_range = 460.0;
        tuning.moray.give_up_range = 760.0;
        tuning.moray.strike_range = 65.0;
        tuning.moray.strike.lunge = 45.0;
    }

    /// A code was entered at `tick`: a running recording notes it.
    pub(crate) fn note_code(&mut self, tick: u64, code: crate::codes::Code) {
        if let Some(rec) = &mut self.recorder {
            rec.note_code(tick, code);
        }
    }
    pub(crate) fn note_royal(&mut self, action: crate::royal::Action) {
        if let Some(rec) = &mut self.recorder {
            rec.note_royal(self.tick, action);
        }
    }

    /// A crab moulted at `tick` to grow `skill`'s feat: a running recording
    /// notes it.
    pub(crate) fn note_moult(&mut self, tick: u64, skill: Skill) {
        if let Some(rec) = &mut self.recorder {
            rec.note_moult(tick, skill);
        }
    }

    /// Something was made at the workbench at `tick`: a running recording
    /// notes it.
    pub(crate) fn note_craft(&mut self, tick: u64, craft: impl Into<crate::craft::Craft>) {
        if let Some(rec) = &mut self.recorder {
            rec.note_craft(tick, craft.into());
        }
    }

    /// A crab pinned (or let go of) a goal at `tick`: a running recording
    /// notes it.
    pub(crate) fn note_pin(&mut self, tick: u64, pin: Option<&'static str>) {
        if let Some(rec) = &mut self.recorder {
            rec.note_pin(tick, pin);
        }
    }

    /// A crab ended or resumed the first-hour guide at `tick`: a running
    /// recording notes it.
    pub(crate) fn note_guide(&mut self, tick: u64, on: bool) {
        if let Some(rec) = &mut self.recorder {
            rec.note_guide(tick, on);
        }
    }

    /// The co-op connection, if any.
    pub(crate) fn net_ref(&self) -> Option<&Net> {
        self.net.as_ref()
    }

    /// The co-op connection, if any, to send or ask on.
    pub(crate) fn net_mut(&mut self) -> Option<&mut Net> {
        self.net.as_mut()
    }

    /// A crab went straight home at `tick` (the Home button): a running
    /// recording notes it.
    pub(crate) fn note_home(&mut self, tick: u64) {
        if let Some(rec) = &mut self.recorder {
            rec.note_home(tick);
        }
    }

    /// Put a crab standing still at `pos` into the world.
    pub fn add_crab(&mut self, id: PlayerId, pos: Vec2) {
        let pos = Self::surface_spawn(&self.level, &self.tuning, pos);
        let mut mover = Mover::new(pos);
        mover.stamina = mover.strokes(&self.tuning) as f32; // rested
        self.crabs.push(SimCrab {
            id,
            strain: 0.0,
            scars: 0,
            adapted_depth: self.tuning.strain.starting_depth,
            remote: false,
            mover,
            prev_pos: pos,
            controls: Controls::default(),
            eating: crate::prepared_food::Eating::default(),
            events: StepEvents::default(),
            salvage_receipts: Vec::new(),
            drift_receipts: Vec::new(),
            salvage_identity: 0,
            royal: crate::royal::Progress::default(),
            plunge: crate::plunge::Plunge::default(),
            bell_run: None,
            research_ticket: None,
            eaten: vec![false; self.level.eggs.len()],
            cultures_taken: vec![false; self.level.cultures.len()],
            clues_found: vec![false; self.level.clues.len()],
            teeth_taken: vec![false; self.level.teeth.len()],
            sponges_taken: vec![false; self.level.sponges.len()],
            larder: 0,
            deep_food: DeepFood::Available,
            home_grit: 0,
            fighter: Fighter::new(&self.tuning),
            memory: Memory::new(&self.level, &self.tuning.memory),
            cast_offs: Vec::new(),
            pickup: PickupPreferences::default(),
            stash: Stash::default(),
            econ: crate::economy::Economy::default(),
            gather: crate::economy::gather::GatherProgress::default(),
            dig: econ::DigLedger::default(),
            pending: StepEvents::default(),
            resting: 0,
            wakes_at: None,
            reached: Vec::new(),
        });
    }

    fn surface_spawn(level: &Level, tuning: &Tuning, pos: Vec2) -> Vec2 {
        let Some(cells) = &level.cells else {
            return pos;
        };
        // Only adjust an old surface spawn, not a deliberately underground
        // save or a crab already swimming above the floor.
        if pos.y < level.floor_height(pos.x) - 4.0 {
            return pos;
        }
        let Some(surface) = cells.game_surface_below(
            pos.x,
            tuning.body_half_width * 0.8,
            pos.y + tuning.body_height,
        ) else {
            return pos;
        };
        if surface > pos.y && surface <= pos.y + tuning.body_height {
            Vec2::new(pos.x, surface)
        } else {
            pos
        }
    }

    /// Put another player's crab into the world (co-op): it stands at `pos`
    /// until its first update arrives, and is never stepped here.
    pub fn add_remote_crab(&mut self, id: PlayerId, pos: Vec2) {
        self.add_crab(id, pos);
        if let Some(crab) = self.crabs.last_mut() {
            crab.remote = true;
        }
    }

    /// Take part in a co-op game, as the host (it runs the world) or a guest.
    /// Solo play never calls this. A guest takes the host's word for every
    /// enemy: its own copies may have gone their own way while it played
    /// alone (say, while the host's phone slept), so they wait for the host's
    /// updates. A guest puts its own world aside (its clams, shell grit, nets
    /// and rocks) and shows the host's from the host's word ([`Msg::World`]).
    pub fn go_online(&mut self, host: bool) {
        self.empty_shared_base = None;
        let aside = self.net.take().and_then(|n| n.own);
        let own = match (host, aside) {
            (true, aside) => {
                if let Some(own) = aside {
                    self.come_home(own);
                }
                None
            }
            (false, Some(own)) => Some(own),
            (false, None) => Some(self.own_world()),
        };
        self.net = Some(Net {
            host,
            own,
            ..Net::default()
        });
        if !host {
            for e in &mut self.enemies {
                e.runner = None;
                e.handovers = 0;
            }
        }
    }

    /// Co-op: send `msg` to the host's device (nothing in solo play).
    pub(crate) fn send_to_host(&mut self, msg: Msg) {
        if let Some(net) = &mut self.net {
            net.send(To::Host, msg);
        }
    }

    /// In a co-op game?
    pub fn online(&self) -> bool {
        self.net.is_some()
    }

    /// Runs the world: in solo play, or as a co-op host.
    pub fn is_host(&self) -> bool {
        self.net.as_ref().is_none_or(|n| n.host)
    }

    /// Does this device run enemy `id`? An enemy hunting a crab runs on that
    /// crab's device; one hunting nobody, on the host's. In solo play this
    /// device runs everything.
    pub fn runs(&self, id: u32) -> bool {
        self.enemies
            .iter()
            .find(|e| e.id == id)
            .is_some_and(|e| runs_here(self.is_host(), &self.crabs, e))
    }

    /// Which enemies this device runs, in the order they step.
    fn runs_each(&self, runs: &mut Vec<bool>) {
        let host = self.is_host();
        runs.clear();
        runs.extend(self.enemies.iter().map(|e| runs_here(host, &self.crabs, e)));
    }

    /// The messages this device has to send since the last call.
    pub fn take_outbox(&mut self) -> Vec<Outgoing> {
        self.net
            .as_mut()
            .map(|n| std::mem::take(&mut n.outbox))
            .unwrap_or_default()
    }

    /// A message from another device arrives.
    pub fn receive(&mut self, msg: Msg) {
        let host = self.is_host();
        // A crab we haven't met: a friend who just joined.
        if let Msg::Crab { crab, .. } = &msg
            && self.online()
            && self.crabs.iter().all(|c| c.id != crab.id)
        {
            self.add_remote_crab(crab.id, crab.mover.pos);
        }
        let Some(net) = &mut self.net else {
            return;
        };
        match msg {
            Msg::Crab { at, crab: state } => {
                let Some(crab) = self.crabs.iter_mut().find(|c| c.id == state.id) else {
                    return;
                };
                if crab.remote && Net::newer(&mut net.crab_at, state.id, at) {
                    crab.royal.wearing = state.ribbon.filter(|i| *i < 4);
                    crab.mover = state.mover;
                    crab.fighter = state.fighter;
                    crab.pending.merge(state.events);
                }
            }
            Msg::Enemy { at, enemy: update } | Msg::Handover { at, enemy: update } => {
                let tick = self.tick;
                let Some(e) = self.enemies.iter_mut().find(|e| e.id == update.id) else {
                    // A monkey the host dropped in (the level doesn't have
                    // it): this device meets it from its update.
                    if update.kind == Kind::Monkey && update.state != enemy::State::Gone {
                        self.next_enemy = self.next_enemy.max(update.id + 1);
                        self.enemies.push(update);
                    }
                    return;
                };
                // Handed over since we last heard: whoever runs it now (maybe
                // this device) carries on from this state.
                let fresh = update.handovers > e.handovers;
                if update.handovers < e.handovers
                    || !fresh
                        && (runs_here(host, &self.crabs, e)
                            || net.holding(&update, tick)
                            || !Net::newer(&mut net.enemy_at, (update.id, update.handovers), at))
                {
                    return;
                }
                if fresh {
                    Net::newer(&mut net.enemy_at, (update.id, update.handovers), at);
                }
                // Bubbles on their way to our own crabs stay as we have them:
                // they pop here, and only here.
                let local = |id: &PlayerId| self.crabs.iter().any(|c| c.id == *id && !c.remote);
                let ours: Vec<_> = e
                    .follow_ups
                    .iter()
                    .filter(|f| local(&f.0))
                    .copied()
                    .collect();
                *e = update;
                e.follow_ups.retain(|f| !local(&f.0));
                e.follow_ups.extend(ours);
            }
            Msg::HitEnemy {
                by,
                enemy,
                part,
                hit,
                from_x,
            } => {
                let Some(e) = self.enemies.iter_mut().find(|e| e.id == enemy) else {
                    return;
                };
                // Handed over while this was on its way: pass it on.
                if !runs_here(host, &self.crabs, e) {
                    net.send(runner_of(e), msg);
                    return;
                }
                e.takes_at(part, &hit, from_x, &self.tuning);
                e.heard(by);
            }
            Msg::Blow {
                enemy,
                crab,
                outcome,
            } => {
                let Some(e) = self.enemies.iter_mut().find(|e| e.id == enemy) else {
                    return;
                };
                if !runs_here(host, &self.crabs, e) {
                    net.send(runner_of(e), msg);
                    return;
                }
                {
                    e.heard(crab);
                    let grabs = enemy::grabs(e.kind.tuning(&self.tuning), outcome);
                    enemy::feels(e, crab, outcome, &self.tuning);
                    // Held in its jaws over there: hold on here too, until
                    // the crab's own update says otherwise.
                    if let Some(g) = grabs
                        && let Some(c) = self.crabs.iter_mut().find(|c| c.id == crab)
                    {
                        c.fighter.grabbed = Some(combat::Grabbed {
                            by: enemy,
                            left: g.ticks,
                            struggle: g.struggle,
                            held: 0,
                        });
                    }
                }
            }
            Msg::HitCrab { crab, hit } => {
                self.hit_crab(crab, &hit);
            }
            Msg::Monkeys { near_x } => {
                if host {
                    self.drop_monkeys(near_x);
                }
            }
            Msg::NetCut(i) => {
                if let Some(n) = self.level.nets.get_mut(i) {
                    n.cut = true;
                }
            }
            Msg::RockCracked(i) => {
                if let Some(b) = self.level.brittle.get_mut(i) {
                    b.cracked = true;
                }
            }
            // The host's world, as it stands: a guest shows exactly that
            // (its own waits aside).
            Msg::World {
                nets_cut,
                rocks_cracked,
                clams_bare,
                grit_taken,
                midden_taken,
                bodies_eaten,
                nodes,
                home_pieces,
            } => {
                if host {
                    return;
                }
                self.shared.home_pieces = home_pieces.into_iter().collect();
                for (n, (charges, regrow)) in self.shared.nodes.iter_mut().zip(nodes) {
                    n.charges = charges.min(n.kind.def().charges);
                    n.regrow = regrow;
                }
                for (n, cut) in self.level.nets.iter_mut().zip(nets_cut) {
                    n.cut = cut;
                }
                for (b, cracked) in self.level.brittle.iter_mut().zip(rocks_cracked) {
                    b.cracked = cracked;
                }
                let s = &mut self.shared;
                let regrow = self.tuning.food.regrow_ticks.max(1);
                s.clams.fill(0);
                for (c, bare) in s.clams.iter_mut().zip(clams_bare) {
                    *c = if bare { regrow } else { 0 };
                }
                s.grit_taken.fill(false);
                for (g, taken) in s.grit_taken.iter_mut().zip(grit_taken) {
                    *g = taken;
                }
                s.midden_taken.clear();
                s.bodies_eaten.clear();
                let t = &self.tuning;
                let pieces = midden_taken.iter().enumerate().filter(|p| *p.1);
                for (i, _) in pieces {
                    s.take(Thing::Midden(i), t);
                }
                for (enemy, deaths) in bodies_eaten {
                    s.take(Thing::Body { enemy, deaths }, t);
                }
            }
            // A guest's crab asks for a shared thing: the host gives it to
            // the first to ask while it's there, and tells everyone.
            Msg::Take { by, thing } => {
                if !host {
                    return;
                }
                if self.shared.there(thing, &self.tuning) {
                    self.shared.take(thing, &self.tuning);
                    net.send(
                        To::Everyone,
                        Msg::Taken {
                            by: Some(by),
                            thing,
                        },
                    );
                } else {
                    net.send(To::Player(by), Msg::Taken { by: None, thing });
                }
            }
            // The host's word: gone. One of our crabs that asked for it and
            // is named gets it now (once: its ask is answered).
            Msg::Taken { by, thing } => {
                if host {
                    return;
                }
                match (thing, by) {
                    // Refused: the host's node has no charge left.
                    (Thing::Node(i), None) => {
                        if let Some(n) = self.shared.nodes.get_mut(i) {
                            n.charges = 0;
                        }
                    }
                    _ => self.shared.take(thing, &self.tuning),
                }
                let ours = by.filter(|id| net.asked.contains(&(*id, thing)));
                if matches!(thing, Thing::Node(_)) {
                    // A node has several charges: only the ask this word
                    // answers is done (a friend's gather isn't ours).
                    let answered = net
                        .asked
                        .iter()
                        .position(|a| a.1 == thing && by.is_none_or(|id| a.0 == id));
                    if let Some(at) = answered {
                        net.asked.remove(at);
                    }
                } else {
                    net.asked.retain(|a| a.1 != thing);
                }
                let t = &self.tuning;
                let body_kind = match thing {
                    Thing::Body { enemy, .. } => {
                        self.enemies.iter().find(|e| e.id == enemy).map(|e| e.kind)
                    }
                    _ => None,
                };
                if let (Some(id), Thing::Node(i)) = (ours, thing) {
                    self.finish_node(id, i, false);
                } else if let (Some(id), Thing::Piece(p)) = (ours, thing) {
                    self.finish_piece(id, p);
                } else if let Some(id) = ours
                    && let Some(c) = self.crabs.iter_mut().find(|c| c.id == id && !c.remote)
                {
                    let slot = c.mover.clinging.len();
                    let given = shared::give(
                        &mut c.mover,
                        &mut c.fighter.vitals,
                        &mut c.pending,
                        thing,
                        t,
                    );
                    if given
                        && matches!(thing, Thing::Clam(i) if self.level.clams.get(i).copied() == self.level.deep_food())
                    {
                        c.deep_food = DeepFood::Carried(slot);
                    }
                    if given && let Some(kind) = body_kind {
                        crate::economy::give_drops(c, kind, t, false);
                    }
                }
            }
            Msg::Regrown(thing) => {
                if !host {
                    self.shared.regrown(thing);
                }
            }
            // Names are the game's to show (`src/names.rs`), not a rule.
            // Terrain transfer has no world-install path yet. Until host
            // authority and complete checkpoint validation are wired up,
            // receiving a fragment cannot change the simulation.
            Msg::Name { .. }
            | Msg::Chat(_)
            | Msg::CellTerrain(_)
            | Msg::CellFrame(_)
            | Msg::CellTerrainAck { .. }
            | Msg::CellFrameAck { .. }
            | Msg::CellProbeReady
            | Msg::CellWalkInput { .. }
            | Msg::CellDownInput { .. }
            | Msg::CellUpInput { .. }
            | Msg::CellUpFrame { .. } => {}
        }
    }

    /// The host's word to a device that just joined: how the world stands.
    pub fn world(&self) -> Msg {
        let s = &self.shared;
        Msg::World {
            nets_cut: self.level.nets.iter().map(|n| n.cut).collect(),
            rocks_cracked: self.level.brittle.iter().map(|b| b.cracked).collect(),
            clams_bare: s.clams.iter().map(|&c| c > 0).collect(),
            grit_taken: s.grit_taken.clone(),
            midden_taken: s.midden_taken.clone(),
            bodies_eaten: s.bodies_eaten.clone(),
            nodes: s.nodes.iter().map(|n| (n.charges, n.regrow)).collect(),
            home_pieces: s.home_pieces.iter().copied().collect(),
        }
    }

    /// A friend left: their crab goes, and the host takes over the enemies
    /// their device ran (it tells everyone). Enemies hunting their crab give
    /// up the hunt.
    pub fn remove_crab(&mut self, id: PlayerId) {
        self.crabs.retain(|c| c.id != id || !c.remote);
        let host = self.is_host();
        let tick = self.tick;
        let Some(net) = &mut self.net else {
            return;
        };
        net.crab_at.retain(|c| c.0 != id);
        for e in &mut self.enemies {
            if e.target == Some(id) {
                e.target = None;
            }
            if host && e.runner == Some(id) {
                e.runner = None;
                e.handovers += 1;
                let enemy = e.clone();
                net.send(To::Everyone, Msg::Handover { at: tick, enemy });
            }
        }
    }

    /// Leave the co-op game (the host went): every other crab goes, and this
    /// device runs the whole world again, as in solo play. A guest's own
    /// world comes back as it left it: what its crab took in the host's
    /// world stays on the crab, but the host's clam beds and heaps never
    /// replace its own. Only a ghost net or brittle rock open in the host's
    /// world stays open (its crab may stand past one, or where one was).
    /// Shared things asked for and not yet given are never given.
    pub fn go_offline(&mut self) {
        self.empty_shared_base = None;
        if let Some(own) = self.net.take().and_then(|n| n.own) {
            self.come_home(own);
        }
        self.crabs.retain(|c| !c.remote);
        for e in &mut self.enemies {
            e.runner = None;
            if e.target
                .is_some_and(|t| self.crabs.iter().all(|c| c.id != t))
            {
                e.target = None;
            }
        }
    }

    /// This device's world as it stands, to put aside.
    fn own_world(&self) -> OwnWorld {
        OwnWorld {
            shared: self.shared.clone(),
            nets_cut: self.level.nets.iter().map(|n| n.cut).collect(),
            rocks_cracked: self.level.brittle.iter().map(|b| b.cracked).collect(),
            cells: self.level.cells.clone(),
        }
    }

    /// Back to its own world after a visit (see [`Sim::go_offline`]).
    fn come_home(&mut self, own: OwnWorld) {
        for (n, &cut) in self.level.nets.iter_mut().zip(&own.nets_cut) {
            n.cut |= cut;
        }
        for (b, &cracked) in self.level.brittle.iter_mut().zip(&own.rocks_cracked) {
            b.cracked |= cracked;
        }
        self.shared = own.shared;
        self.level.cells = own.cells;
    }

    /// A guest's own world while it visits the host's (None otherwise): what
    /// it saves.
    pub(crate) fn own_world_aside(&self) -> Option<&OwnWorld> {
        self.net.as_ref().and_then(|n| n.own.as_ref())
    }

    /// Ticks run so far.
    pub fn tick_count(&self) -> u64 {
        self.tick
    }

    /// Game time so far, in seconds.
    pub fn time(&self) -> f64 {
        self.tick as f64 / f64::from(TICKS_PER_SECOND)
    }

    /// All the crabs, in a fixed order.
    pub fn crabs(&self) -> &[SimCrab] {
        &self.crabs
    }

    /// One crab, if it exists.
    pub fn crab(&self, id: PlayerId) -> Option<&SimCrab> {
        self.crabs.iter().find(|c| c.id == id)
    }

    /// Mutable access to one crab (tests use this to set up a situation).
    pub fn crab_mut(&mut self, id: PlayerId) -> Option<&mut SimCrab> {
        self.crabs.iter_mut().find(|c| c.id == id)
    }

    /// Tell a crab what its player wants. Walking and holding jump simply
    /// replace the old values. A *press* (jump, dodge) is kept until a tick
    /// has used it, even if the player already let go: a quick tap between
    /// two ticks still counts.
    pub fn set_controls(&mut self, id: PlayerId, new: Controls) {
        if let Some(crab) = self.crab_mut(id) {
            let c = &mut crab.controls;
            c.walk = new.walk;
            c.eat_held = new.eat_held;
            c.gather_held = new.gather_held;
            c.jump_held = new.jump_held;
            c.dodge_held = new.dodge_held;
            c.dig_held = new.dig_held;
            c.dig_up = new.dig_up;
            c.down = new.down;
            c.jump_pressed |= new.jump_pressed;
            c.dodge_pressed |= new.dodge_pressed;
            c.block_held = new.block_held;
            c.smash_held = new.smash_held;
            c.smash_pressed |= new.smash_pressed;
            c.jab_pressed |= new.jab_pressed;
            c.block_pressed |= new.block_pressed;
        }
    }

    /// All the enemies, in the fixed order they step in.
    pub fn enemies(&self) -> &[Enemy] {
        &self.enemies
    }

    /// Mutable access to the enemies (tests use this to set up a fight).
    pub fn enemies_mut(&mut self) -> &mut [Enemy] {
        &mut self.enemies
    }

    /// Bring in the level's animals (the game does this once, after it
    /// starts recording, so replays carry them). Headless runs and tests
    /// leave the level empty unless they ask.
    pub fn populate(&mut self) {
        for (kind, at) in self.level.foes.clone() {
            self.spawn_enemy(kind, at);
        }
    }

    /// Put an enemy into the world, standing on the floor at `x` (`pos.y` is
    /// ignored: it walks on the sea floor). Returns its id.
    pub fn spawn_enemy(&mut self, kind: Kind, pos: Vec2) -> u32 {
        let id = self.next_enemy;
        self.next_enemy += 1;
        // A cavern's floor when it is authored there, the sea floor otherwise.
        let floor = self.level.placed_footing(pos.x, pos.y);
        let half = kind.tuning(&self.tuning).body.0 * 0.5;
        let surface = self
            .level
            .cells
            .as_ref()
            .and_then(|cells| {
                cells.spawn_surface(
                    &self.level,
                    pos.x,
                    half,
                    if kind == Kind::Moray {
                        self.tuning.moray.body.1
                    } else {
                        0.0
                    },
                    floor + self.tuning.body_height * 2.0,
                )
            })
            .unwrap_or(floor);
        // Midwater hazards retain their authored depth; benthic occupants
        // still settle on the live bed.
        let at = if kind.keeps_depth() {
            pos
        } else {
            Vec2::new(pos.x, surface)
        };
        self.enemies.push(Enemy::new(id, kind, at, &self.tuning));
        if let Some(rec) = &mut self.recorder {
            rec.note_spawn(self.tick, kind, pos);
        }
        id
    }

    /// A few monkeys from outer space drop in near `near_x` (the `monkeys`
    /// code). Their spread comes from the sim's own generator. A recording
    /// notes the code, not the monkeys, so a replay drops the same ones.
    pub(crate) fn drop_monkeys(&mut self, near_x: f32) {
        for i in 0..crate::codes::MONKEYS {
            let spread = (i as f32 - (crate::codes::MONKEYS as f32 - 1.0) / 2.0) * 240.0;
            let jitter = self.rng.range(0, 80) as f32 - 40.0;
            let x =
                (near_x + spread + jitter).clamp(self.level.min_x + 40.0, self.level.max_x - 40.0);
            let id = self.next_enemy;
            self.next_enemy += 1;
            let at = Vec2::new(x, self.level.floor_height(x));
            let mut m = Enemy::new(id, Kind::Monkey, at, &self.tuning);
            m.facing = if near_x >= x { 1.0 } else { -1.0 };
            self.enemies.push(m);
        }
    }

    /// A hit reaches a crab: the one way damage gets to it (see
    /// [`combat::crab_takes`]). The events show up with the next tick's.
    pub fn hit_crab(&mut self, id: PlayerId, hit: &Hit) -> Outcome {
        let t = &self.tuning;
        let Some(crab) = self.crabs.iter_mut().find(|c| c.id == id) else {
            return Outcome::Ignored;
        };
        // Another device's crab: it takes the hit there.
        if crab.remote {
            if let Some(net) = &mut self.net {
                net.send(
                    To::Player(id),
                    Msg::HitCrab {
                        crab: id,
                        hit: *hit,
                    },
                );
            }
            return Outcome::Ignored;
        }
        crab.eating.cancel();
        let mut ev = StepEvents::default();
        let outcome = combat::crab_defends(&mut crab.fighter, &mut crab.mover, hit, t, &mut ev);
        crab.pending.merge(ev);
        outcome
    }

    /// Advance the world by one [`STEP`].
    pub fn tick(&mut self) {
        let _ = self.tick_inner(false, None);
    }

    /// Capture the sole stationary host crab for the isolated spectator-frame
    /// experiment. Any movement, action, creature, or ambiguous local/remote
    /// ownership is rejected; this does not enable playable co-op.
    pub fn idle_shared_cell_force(&self) -> Option<crate::underwater::HostPlayerForce> {
        if !self.online()
            || !self.is_host()
            || self.crabs.len() != 1
            || !self.enemies.is_empty()
            || self.recorder.is_some()
            || !self.tick.is_multiple_of(4)
        {
            return None;
        }
        let crab = &self.crabs[0];
        if crab.remote
            || crab.controls != Controls::default()
            || crab.events.jumped
            || crab.mover.vel != Vec2::ZERO
        {
            return None;
        }
        let half_height = crab.mover.material_half_height(&self.tuning);
        let half_width = crab.mover.half_width(&self.tuning);
        let center = crab.mover.pos + Vec2::Y * half_height;
        if !center.is_finite() || !half_width.is_finite() || !half_height.is_finite() {
            return None;
        }
        Some(crate::underwater::HostPlayerForce {
            player: crab.id,
            x: center.x,
            y: center.y,
            half_width,
            half_height,
            wake_x: 0.0,
            wake_y: 0.0,
            walking: 0,
            grounded: crab.mover.grounded,
            jumped: false,
            dig: None,
        })
    }

    /// Capture a single host crab's horizontal walking terrain effects for
    /// the guarded spectator experiment. Other actions and upward motion are
    /// rejected; the real game continues to own player physics.
    pub fn walking_shared_cell_force(&self) -> Option<crate::underwater::HostPlayerForce> {
        if !self.online() || !self.is_host() || self.crabs.len() != 1 {
            return None;
        }
        self.local_shared_walking_force()
    }

    /// Capture a single local walker's forces for the guarded two-player prototype.
    pub fn local_shared_walking_force(&self) -> Option<crate::underwater::HostPlayerForce> {
        if !self.tick.is_multiple_of(4) {
            return None;
        }
        self.local_shared_walking_force_any_tick()
            .filter(|force| force.dig.is_none_or(|dig| dig.dy != 1))
    }

    pub(crate) fn local_shared_walking_force_any_tick(
        &self,
    ) -> Option<crate::underwater::HostPlayerForce> {
        if !self.online()
            || self.crabs.len() > 2
            || !self.enemies.is_empty()
            || self.recorder.is_some()
            || self.crabs.iter().filter(|c| !c.remote).count() != 1
        {
            return None;
        }
        let crab = self.crabs.iter().find(|c| !c.remote)?;
        let mut remaining = crab.controls;
        let walk = remaining.walk;
        let digging = remaining.dig_held;
        let down = digging && remaining.down;
        let up = digging && remaining.dig_up;
        remaining.walk = 0.0;
        remaining.dig_held = false;
        if down {
            remaining.down = false;
        }
        if up {
            remaining.dig_up = false;
        }
        let velocity = crab.mover.vel;
        if crab.remote
            || remaining != Controls::default()
            || !walk.is_finite()
            || !(-1.0..=1.0).contains(&walk)
            || (digging && !down && !up && walk.abs() <= 0.1)
            || (up && (down || walk != 0.0))
            || crab.events.jumped
            || !velocity.is_finite()
            || (velocity.y > 0.0 && !up)
            || velocity.x.abs() > 1000.0
            || velocity.y.abs() > 1000.0
        {
            return None;
        }
        let half_height = crab.mover.material_half_height(&self.tuning);
        let half_width = crab.mover.half_width(&self.tuning);
        let center = crab.mover.pos + Vec2::Y * half_height;
        if !center.is_finite() || !half_width.is_finite() || !half_height.is_finite() {
            return None;
        }
        Some(crate::underwater::HostPlayerForce {
            player: crab.id,
            x: center.x,
            y: center.y,
            half_width,
            half_height,
            wake_x: velocity.x,
            wake_y: velocity.y,
            walking: if walk.abs() > 0.1 {
                walk.signum() as i8
            } else {
                0
            },
            grounded: crab.mover.grounded,
            jumped: false,
            dig: digging.then_some(crate::underwater::HostDig {
                dx: if down || up { 0 } else { walk.signum() as i8 },
                dy: if up {
                    1
                } else if down {
                    -1
                } else {
                    0
                },
                force: 48,
            }),
        })
    }

    /// Start the isolated actor-free shared-cell clock at a fresh game tick.
    pub fn begin_empty_shared_cells(&mut self) -> bool {
        if !self.online()
            || self.tick != 0
            || !self.crabs.is_empty()
            || !self.enemies.is_empty()
            || self.recorder.is_some()
            || self.empty_shared_base.is_some()
        {
            return false;
        }
        let Some(cells) = &self.level.cells else {
            return false;
        };
        if !cells.is_game_world() || cells.tick_count() >= u64::MAX - 1_000_000 {
            return false;
        }
        self.empty_shared_base = Some(cells.tick_count());
        true
    }

    pub(crate) fn empty_shared_base(&self) -> Option<u64> {
        self.empty_shared_base
    }

    /// Isolated actor-free cellular lockstep seam. A validated frame must have
    /// advanced terrain at the exact solo 30 Hz cadence before this is called.
    /// Fresh sessions only: crabs, enemies, recording, and nonzero starting
    /// clocks are not supported. Live game code does not call this method.
    pub fn tick_empty_shared_cells(&mut self) -> bool {
        let Some(expected) = self
            .empty_shared_base
            .and_then(|base| base.checked_add(self.tick / 4 + 1))
        else {
            return false;
        };
        if !self.online()
            || !self.crabs.is_empty()
            || !self.enemies.is_empty()
            || self.recorder.is_some()
            || self.tick >= u64::MAX - 1_000_000
            || self
                .level
                .cells
                .as_ref()
                .is_none_or(|cells| !cells.is_game_world() || cells.tick_count() != expected)
        {
            return false;
        }
        self.tick_inner(true, None)
    }

    /// Begin a fresh guarded guest session with exactly one local walker.
    pub fn begin_guest_shared_walking(&mut self) -> bool {
        if !self.online()
            || self.is_host()
            || self.tick != 0
            || !self.enemies.is_empty()
            || self.recorder.is_some()
            || self.empty_shared_base.is_some()
            || self.crabs.len() > 2
            || self.crabs.iter().filter(|c| !c.remote).count() != 1
        {
            return false;
        }
        let Some(cells) = &self.level.cells else {
            return false;
        };
        if !cells.is_game_world() || cells.tick_count() >= u64::MAX - 1_000_000 {
            return false;
        }
        self.empty_shared_base = Some(cells.tick_count());
        true
    }

    /// Advance one guest tick only after the authoritative terrain frame.
    pub fn tick_guest_shared_walking(&mut self) -> bool {
        self.tick_guest_external(false)
    }

    pub(crate) fn tick_guest_up_external(&mut self) -> bool {
        self.tick_guest_external(true)
    }

    fn tick_guest_external(&mut self, allow_up: bool) -> bool {
        let Some(expected) = self
            .empty_shared_base
            .and_then(|b| b.checked_add(self.tick / 4 + 1))
        else {
            return false;
        };
        if !self.online()
            || self.is_host()
            || !self.enemies.is_empty()
            || self.recorder.is_some()
            || self.crabs.len() > 2
            || self.crabs.iter().filter(|c| !c.remote).count() != 1
            || self.tick >= u64::MAX - 1_000_000
            || self
                .level
                .cells
                .as_ref()
                .is_none_or(|c| c.tick_count() != expected)
        {
            return false;
        }
        let crab = self
            .crabs
            .iter()
            .find(|c| !c.remote)
            .expect("one local crab checked");
        let mut controls = crab.controls;
        let digging = controls.dig_held;
        let down = digging && controls.down;
        let up = digging && controls.dig_up;
        controls.walk = 0.0;
        controls.dig_held = false;
        if down {
            controls.down = false;
        }
        if up {
            controls.dig_up = false;
        }
        if controls != Controls::default()
            || crab.events.jumped
            || !crab.mover.vel.is_finite()
            || (crab.mover.vel.y > 0.0 && !up)
            || !crab.controls.walk.is_finite()
            || crab.controls.walk.abs() > 1.0
            || (digging && !down && !up && crab.controls.walk.abs() <= 0.1)
            || (up && (!allow_up || down || crab.controls.walk != 0.0))
            || (allow_up && (down || crab.controls.walk != 0.0 || (digging && !up)))
        {
            return false;
        }
        self.tick_inner(true, None)
    }

    /// Advance the local host actor after an externally validated upward
    /// terrain operation. Experimental; normal gameplay never calls this.
    pub(crate) fn tick_host_up_external(&mut self) -> bool {
        if !self.online()
            || !self.is_host()
            || self.tick >= u64::MAX - 1_000_000
            || self
                .local_shared_walking_force_any_tick()
                .is_none_or(|force| force.walking != 0 || force.dig.is_some_and(|dig| dig.dy != 1))
        {
            return false;
        }
        self.tick_inner(true, None)
    }

    /// Advance a guarded host tick between shared material frames. Unsupported
    /// input and active-window changes are rejected before modifying the Sim.
    /// The real game does not call this experimental method.
    pub fn tick_host_shared_between(&mut self) -> bool {
        if !self.online()
            || !self.is_host()
            || self.tick.is_multiple_of(4)
            || self.tick >= u64::MAX - 1_000_000
            || self
                .local_shared_walking_force_any_tick()
                .is_none_or(|force| force.dig.is_some_and(|dig| dig.dy == 1))
        {
            return false;
        }
        let Some(crab) = self.crabs.iter().find(|c| !c.remote) else {
            return false;
        };
        let Some(cells) = self.level.cells.as_ref() else {
            return false;
        };
        let mut probe = cells.clone();
        probe.follow_player(&self.level, crab.mover.pos.x, crab.mover.pos.y);
        if probe != *cells {
            return false;
        }
        self.tick_inner(false, None)
    }

    /// Transactionally advance a material tick with one authenticated remote
    /// walker. Caller must bind the remote identity to its connection.
    pub fn tick_host_with_shared_walker(
        &mut self,
        remote: crate::underwater::HostPlayerForce,
    ) -> bool {
        let Some(local) = self.local_shared_walking_force() else {
            return false;
        };
        if !self.online()
            || !self.is_host()
            || !self.tick.is_multiple_of(4)
            || self
                .level
                .cells
                .as_ref()
                .is_none_or(|cells| !cells.is_game_world())
            || local.player == remote.player
            || !self.crabs.iter().any(|c| c.remote && c.id == remote.player)
        {
            return false;
        }
        let mut next = self.clone();
        if !next.tick_inner(false, Some(remote)) {
            return false;
        }
        *self = next;
        true
    }

    #[cfg(test)]
    pub(crate) fn test_unstaged_host_walker(
        &mut self,
        remote: crate::underwater::HostPlayerForce,
    ) -> bool {
        self.tick_inner(false, Some(remote))
    }

    fn tick_inner(
        &mut self,
        external_terrain: bool,
        remote_walk: Option<crate::underwater::HostPlayerForce>,
    ) -> bool {
        // A portable solo replay requires a complete starting archive. Cold
        // paging has a separate lifetime; never export a replay whose hash
        // would depend on payloads already evicted from the runtime.
        if self
            .level
            .cells
            .as_ref()
            .is_some_and(|world| world.archive_incomplete())
        {
            self.recorder = None;
        }
        let mut owned = self.owned_rng.take();
        let result = self.tick_region_inner(external_terrain, remote_walk, owned.as_mut(), false);
        if let Some(streams) = &mut owned {
            streams.retain(|id, _| self.enemies.iter().any(|e| e.id == *id));
            for enemy in &self.enemies {
                streams
                    .entry(enemy.id)
                    .or_insert_with(|| Rng::new(SEED ^ u64::from(enemy.id)));
            }
        }
        self.owned_rng = owned;
        result
    }

    pub(crate) fn tick_fixed_terrain(&mut self) {
        let mut owned = self.owned_rng.take();
        self.tick_region_inner(false, None, owned.as_mut(), true);
        if let Some(streams) = &mut owned {
            streams.retain(|id, _| self.enemies.iter().any(|e| e.id == *id));
            for enemy in &self.enemies {
                streams
                    .entry(enemy.id)
                    .or_insert_with(|| Rng::new(SEED ^ u64::from(enemy.id)));
            }
        }
        self.owned_rng = owned;
    }

    /// Queue personal-memory reads before accepting an authoritative frame.
    /// A caller may wait here without consuming controls or journal ticks.
    pub fn memory_pages_ready(&mut self) -> bool {
        if !self
            .tick
            .is_multiple_of(self.tuning.memory.step_ticks as u64)
        {
            return true;
        }
        let mut ready = true;
        for crab in self.crabs.iter_mut().filter(|crab| !crab.remote) {
            let eye = crab.mover.pos + Vec2::new(0.0, crab.mover.height(&self.tuning));
            ready &= crab
                .memory
                .paging_ready(eye, crab.mover.lantern_glow(), &self.tuning.memory);
        }
        ready
    }

    fn preflight_local_terrain(&mut self) -> bool {
        if let Some(pos) = self.crabs.iter().find(|c| !c.remote).map(|c| c.mover.pos)
            && let Some(mut cells) = self.level.cells.take()
        {
            let ready = cells.prepare_paged_follow(&self.level, pos.x, pos.y, self.tick);
            self.level.cells = Some(cells);
            return ready;
        }
        true
    }

    fn tick_region_inner(
        &mut self,
        external_terrain: bool,
        remote_walk: Option<crate::underwater::HostPlayerForce>,
        mut regional_rng: Option<&mut std::collections::BTreeMap<u32, Rng>>,
        fixed_region: bool,
    ) -> bool {
        let outside = !external_terrain
            && !fixed_region
            && self.crabs.iter().find(|c| !c.remote).is_some_and(|crab| {
                self.level
                    .cells
                    .as_ref()
                    .is_some_and(|cells| !cells.contains_world(crab.mover.pos.x, crab.mover.pos.y))
            });
        // Home may also leave a full dirty personal-memory cache. Recover its
        // terrain first so a coherent save can free both caches while memory
        // reads wait; never save Home against the distant pre-teleport window.
        if outside && !self.preflight_local_terrain() {
            return false;
        }
        if !self.memory_pages_ready() {
            return false;
        }
        // Ordinary movement retains the memory-before-terrain gate.
        if !external_terrain && !fixed_region {
            if !outside && !self.preflight_local_terrain() {
                return false;
            }
            if let Some(pos) = self.crabs.iter().find(|c| !c.remote).map(|c| c.mover.pos)
                && let Some(mut cells) = self.level.cells.take()
            {
                cells.follow_player(&self.level, pos.x, pos.y);
                self.level.cells = Some(cells);
            }
        }
        if !external_terrain
            && fixed_region
            && let Some(mut cells) = self.level.cells.take()
        {
            cells.advance_local_falls(
                &self.level,
                u64::MAX,
                crate::underwater::FALL_CATCHUP_BUDGET,
            );
            self.level.cells = Some(cells);
        }
        // Material advances at 30 Hz inside the fixed-step simulation. Full
        // cellular sessions simulate every actor locally from ordered inputs;
        // the older force-transport probes supply their terrain separately.
        if !external_terrain && let Some(cells) = self.level.cells.as_mut() {
            // Do not leave an invisible crab-shaped exclusion behind when
            // the player leaves the experimental cell field.
            cells.clear_game_crab();
            // One crab has no other body to reserve. With several, snapshot
            // every body before moving any crab so order cannot change the
            // terrain reservations observed by a later crab.
            let bodies: Vec<_> = if self.crabs.iter().filter(|c| !c.remote).nth(1).is_some() {
                self.crabs
                    .iter()
                    .filter(|c| !c.remote)
                    .map(|c| {
                        let m = &c.mover;
                        let center = m.pos + Vec2::Y * m.material_half_height(&self.tuning);
                        let (x, y) = cells.local_cell(center.x, center.y);
                        (
                            c.id,
                            (
                                x as i32,
                                y as i32,
                                (m.half_width(&self.tuning) / 4.0).ceil().max(1.0) as i32,
                                (m.height(&self.tuning) / 8.0).ceil().max(1.0) as i32,
                            ),
                        )
                    })
                    .collect()
            } else {
                Vec::new()
            };
            for crab in self.crabs.iter_mut().filter(|c| !c.remote) {
                cells.reserve_other_crabs(
                    bodies
                        .iter()
                        .filter(|(id, _)| *id != crab.id)
                        .map(|(_, body)| *body),
                );
                let m = &mut crab.mover;
                let center = m.pos + Vec2::Y * m.material_half_height(&self.tuning);
                if cells.contains_world(center.x, center.y) {
                    let (x, y) = cells.local_cell(center.x, center.y);
                    cells.set_game_crab(
                        x,
                        y,
                        m.half_width(&self.tuning) / 4.0,
                        m.height(&self.tuning) / 8.0,
                    );
                    if crab.events.jumped {
                        let (_, foot_y) = cells.local_cell(m.pos.x, m.pos.y);
                        cells.react_to_jump(x, foot_y);
                    }
                    let walk = crab.controls.walk.clamp(-1.0, 1.0);
                    let digging = crab.controls.dig_held;
                    if self.tick.is_multiple_of(4) {
                        let (dx, dy) = if digging && crab.controls.dig_up {
                            (0, 1)
                        } else if digging && crab.controls.down {
                            (0, -1)
                        } else if digging && walk.abs() > 0.1 {
                            (walk.signum() as i32, 0)
                        } else {
                            (0, 0)
                        };
                        let target = cells.game_dig_load(x, y, dx, dy);
                        // Smooth changing contact over a few material steps,
                        // so a shifting pebble does not make speed flicker.
                        m.dig_load += (target - m.dig_load) * 0.3;
                        if target > 0.0 && (dx, dy) != (0, 0) {
                            // Sediment under the claws: a new block of it is
                            // Excavating experience (see `Sim::dig_step`).
                            crab.dig.credit(x, y, dx, dy);
                        }
                    }
                    if ((digging && crab.controls.dig_up)
                        || (!digging && (crab.controls.jump_held || crab.controls.jump_pressed))
                        || m.vel.y > 0.0)
                        && !cells.clear_for_crab(x, y + 4.0)
                    {
                        cells.push_for_crab(x, y + 4.0, 0, 1, 48);
                    } else if self.tick.is_multiple_of(4)
                        && !digging
                        && !m.grounded
                        && m.vel.y < 0.0
                        && !cells.clear_for_crab(x, y)
                    {
                        if let Some(remote) = remote_walk {
                            if !cells.dig_primary_shared(&remote, x, y, 0, -1) {
                                return false;
                            }
                        } else {
                            cells.push_for_crab(x, y, 0, -1, 48);
                        }
                    } else if self.tick.is_multiple_of(4) && digging && crab.controls.down {
                        if let Some(remote) = remote_walk {
                            if !cells.dig_primary_shared(&remote, x, y - 2.0, 0, -1) {
                                return false;
                            }
                        } else {
                            cells.swoop_dig_pebbles(48);
                            cells.push_for_crab(x, y - 2.0, 0, -1, 48);
                        }
                    } else if self.tick.is_multiple_of(4) && digging && walk.abs() > 0.1 {
                        if let Some(remote) = remote_walk {
                            if !cells.dig_primary_shared(
                                &remote,
                                x + walk.signum(),
                                y,
                                walk.signum() as i32,
                                0,
                            ) {
                                return false;
                            }
                        } else {
                            cells.push_for_crab(x + walk.signum(), y, walk.signum() as i32, 0, 48);
                        }
                    }
                    if self.tick.is_multiple_of(4) && !digging && m.grounded && walk.abs() > 0.1 {
                        if let Some(remote) = remote_walk {
                            if !cells.brush_shared(&remote, walk.signum() as i32, false) {
                                return false;
                            }
                        } else {
                            cells.brush_walking_sand(walk.signum() as i32);
                        }
                    }
                    if self.tick.is_multiple_of(4) {
                        // Walking stirs the water, but footsteps should not
                        // excavate the bed underneath the crab.
                        // Scale the wake with actual speed, so a sprint or
                        // dodge stirs more water than a slow step or a
                        // crab pushing against an immovable obstacle.
                        let wake_x = (m.vel.x / self.tuning.walk_speed * 1.5).clamp(-2.5, 2.5);
                        let wake_y = (m.vel.y / self.tuning.walk_speed).clamp(-2.5, 2.5);
                        cells.react_to_swim(x, y, wake_x, wake_y);
                        cells.stir(
                            x,
                            y,
                            m.vel.x * STEP / 4.0 * 0.45,
                            m.vel.y * STEP / 4.0 * 0.45,
                        );
                    }
                }
            }
            if self.tick.is_multiple_of(4) {
                let mut stepped = false;
                if let Some(remote) = remote_walk
                    && !cells.apply_disjoint_walker(&self.tuning, &remote)
                {
                    if !cells.apply_contact_walker(&self.tuning, &remote)
                        || !cells.step_contact_pair(&remote)
                    {
                        return false;
                    }
                    stepped = true;
                }
                if !stepped {
                    cells.step(0.35);
                }
            }
        }
        if !external_terrain
            && let (Some(salvage), Some(cells)) = (&mut self.salvage, &self.level.cells)
        {
            for c in &self.crabs {
                if c.fighter.dead.is_some() || c.mover.carrying.is_some() {
                    let at = c.mover.pos + Vec2::Y * c.mover.height(&self.tuning);
                    salvage.drop_carried(c.id, at);
                    salvage.drop_valve(c.id, at);
                }
            }
            if let crate::salvage::FindPhase::Carried(id) = salvage.phase
                && salvage.has_find
                && let Some(c) = self.crabs.iter().find(|c| c.id == id && !c.remote)
            {
                let at = c.mover.pos + Vec2::Y * c.mover.height(&self.tuning);
                if salvage.position != at {
                    salvage.position = at;
                    salvage.revision = salvage.revision.saturating_add(1);
                }
            }
            if let crate::salvage::ValvePhase::Carried(id) = salvage.valve_phase
                && salvage.has_valve
                && let Some(c) = self.crabs.iter().find(|c| c.id == id && !c.remote)
            {
                let at = c.mover.pos + Vec2::Y * c.mover.height(&self.tuning);
                if salvage.valve_position != at {
                    salvage.valve_position = at;
                    salvage.valve_revision = salvage.valve_revision.saturating_add(1);
                }
            }
            let _events = salvage.step(cells);
        }
        if !external_terrain && let (Some(run), Some(cells)) = (&mut self.canyon, &self.level.cells)
        {
            for crab in &self.crabs {
                if crab.remote {
                    continue;
                }
                let at = crab.mover.pos + Vec2::Y * crab.mover.height(&self.tuning);
                if crab.fighter.dead.is_some() || crab.mover.carrying.is_some() {
                    run.drop_practice(crab.id, at);
                    run.drop_catcher(crab.id, at);
                } else {
                    run.sync_carrier(crab.id, at);
                }
            }
            run.step(self.tick, cells, &self.level, &self.tuning);
        }
        if let Some(rec) = &mut self.recorder
            && let Some(crab) = self.crabs.iter().find(|c| !c.remote)
        {
            rec.note(self.tick, crab.controls);
        }
        // The canyon's tide turns on the clock, the same for everyone.
        self.level.tide = self.tuning.tide.flow(self.tick);
        // Clam beds grow back on the clock of the world they lie in: here,
        // in solo play or on the host (which tells everyone); a guest's own
        // world, waiting aside, grows its own meanwhile.
        if self.is_host() {
            let mut grown: Vec<Thing> = self.shared.grow().into_iter().map(Thing::Clam).collect();
            grown.extend(self.shared.grow_nodes().into_iter().map(Thing::Node));
            if let Some(n) = &mut self.net {
                for thing in grown {
                    n.send(To::Everyone, Msg::Regrown(thing));
                }
            }
        } else if let Some(own) = self.net.as_mut().and_then(|n| n.own.as_mut()) {
            own.shared.grow();
            own.shared.grow_nodes();
        }
        self.shared
            .forget_bodies(|id| self.enemies.iter().find(|e| e.id == id).map(|e| e.deaths));
        let health_before: Vec<f32> = self.crabs.iter().map(|c| c.fighter.vitals.health).collect();
        for crab in &mut self.crabs {
            crab.prev_pos = crab.mover.pos;
            let mut ev = std::mem::take(&mut crab.pending);
            if crab.remote {
                crab.events = ev;
                continue;
            }
            strain::step(crab, &self.tuning.strain);
            // Time passes for food whatever the crab is doing.
            food_timers(crab, &self.tuning, &mut ev);
            crab.econ.tick(self.tick + 1);
            crab.sync_econ();
            crate::moult::harden(crab, &self.tuning, &mut ev);
            // Hit-stop: frozen for a moment as a blow lands. Presses wait.
            let f = &mut crab.fighter;
            if f.vitals.hitstop > 0 {
                f.vitals.hitstop -= 1;
                crate::royal::step(crab);
                crab.events = ev;
                continue;
            }
            // Dead: still, until it wakes tucked in its home shell, or in the
            // last crevice it rested in (Valheim's death and beds, `world.md`).
            // What it carried (on its back and its shell) stays in its
            // cast-off shell where it fell; what it is (strokes, lantern,
            // claws, skills) it keeps.
            if f.dead.is_some_and(|d| d >= self.tuning.respawn_ticks) {
                // It wakes at the reached rest point nearest where it fell;
                // a fall in a boss's arena wakes it at that door with its
                // load kept, to try again straight away.
                let fell = crab.mover.pos;
                let (spot, boss, name, kind) =
                    match crate::rest_points::wake(&crab.reached, &self.rest, fell) {
                        Some(w) => (w.point.at, w.boss, w.point.name.as_str(), &w.point.kind),
                        None => (
                            self.level.home_den,
                            false,
                            "home",
                            &crate::level::rest::RestKind::Home,
                        ),
                    };
                let (spot, tucked) = match kind {
                    crate::level::rest::RestKind::Crevice(i) => {
                        (self.level.door_and_den(Place::Crevice(*i)).1, true)
                    }
                    crate::level::rest::RestKind::Home => (self.level.home_den, true),
                    _ => (spot, false),
                };
                let (carrying, clinging) = if boss {
                    (
                        crab.mover.carrying.take(),
                        std::mem::take(&mut crab.mover.clinging),
                    )
                } else {
                    if let DeepFood::Carried(slot) = crab.deep_food {
                        crab.deep_food = DeepFood::Dropped(
                            crab.cast_offs.len()
                                + usize::from(crab.mover.carrying.is_some())
                                + slot,
                        );
                    }
                    let m = &crab.mover;
                    crab.cast_offs.extend(m.load().map(|carrying| CastOff {
                        pos: m.pos,
                        carrying,
                        recoverable: true,
                    }));
                    (None, Vec::new())
                };
                if boss {
                    crate::rest_points::mark(&mut crab.reached, name);
                }
                *f = Fighter::new(&self.tuning);
                let den = spot;
                crab.mover = crate::physics::Mover {
                    carrying,
                    clinging,
                    prepared_food: std::mem::take(&mut crab.mover.prepared_food),
                    upgrades: crab.mover.upgrades,
                    lantern: crab.mover.lantern,
                    lantern_dim: crab.mover.lantern_dim,
                    scissor_claw: crab.mover.scissor_claw,
                    glass_grips: crab.mover.glass_grips,
                    climb_xp: crab.mover.climb_xp,
                    swim_xp: crab.mover.swim_xp,
                    fight_xp: crab.mover.fight_xp,
                    data_xp: crab.mover.data_xp,
                    hulk: crab.mover.hulk,
                    glow: crab.mover.glow,
                    // Its body: what it grew, and a soft shell still soft.
                    feats: std::mem::take(&mut crab.mover.feats),
                    moults: crab.mover.moults,
                    soft: crab.mover.soft,
                    growing: crab.mover.growing,
                    proven: std::mem::take(&mut crab.mover.proven),
                    // Only home and a crevice tuck it in; elsewhere it
                    // wakes standing at the rest point.
                    shelter: if tucked { Shelter::In } else { Shelter::Out },
                    tucked: if tucked { 1.0 } else { 0.0 },
                    ..crate::physics::Mover::new(den)
                };
                crab.mover.stamina = crab.mover.strokes(&self.tuning) as f32;
                crab.prev_pos = den;
                ev.respawned = true;
            }
            // In its home shell the claws stay folded (nothing queued comes
            // out in there either).
            let sheltered = crab.mover.shelter != Shelter::Out;
            let asked = if sheltered {
                f.queued = None;
                home::claws_folded(crab.controls)
            } else {
                crab.controls
            };
            // A moray holds its extended jaws still. Leave the crab at the
            // actual point of contact, including on the defender in co-op.
            // An interrupted eel lets go before the crab's movement step.
            let holder = f
                .grabbed
                .and_then(|grab| self.enemies.iter().find(|e| e.id == grab.by));
            if f.grabbed.is_some() && !holder.is_some_and(|e| enemy::holds(e, crab.id)) {
                f.grabbed = None;
                ev.freed = true;
            }
            let jaws = holder.filter(|e| e.kind == Kind::Moray);
            let mut controls =
                combat::before_step(f, &mut crab.mover, &asked, &self.tuning, &mut ev);
            // Bulked up: a little slower on its feet.
            if crab.mover.hulk {
                controls.walk *= self.tuning.hulk.walk;
            }
            let f = &crab.fighter;
            let free = f.swing.is_none() && !f.blocking && f.knocked == 0;
            let held_angle = f.grabbed.map(|_| crab.mover.water_angle);
            if jaws.is_some() && f.grabbed.is_some() {
                crab.mover.vel = Vec2::ZERO;
            } else if sheltered || home::walks_in(&crab.mover, &controls, free, &self.level) {
                ev.merge(home::step(
                    &mut crab.mover,
                    &controls,
                    &self.level,
                    &self.tuning,
                    STEP,
                ));
            } else if crab.plunge.carried()
                && let Some(places) = crate::plunge::places()
            {
                crate::plunge::carry(crab, places);
            } else {
                ev.merge(crate::chimney::step(
                    &mut self.level,
                    &mut crab.mover,
                    &controls,
                    &self.tuning,
                ));
            }
            if let Some(angle) = held_angle {
                crab.mover.water_angle = angle;
                crab.mover.water_spin = 0.0;
            }
            combat::after_step(&mut crab.fighter, &crab.mover);
            crush(crab, &mut self.enemies, &self.tuning, &mut ev);
            crate::royal::step(crab);
            crab.events = ev;
            if crab.fighter.dead.is_none()
                && let Some(i) = self.level.visit_vents(crab.mover.pos)
                && let Some(net) = &mut self.net
            {
                net.send(To::Everyone, Msg::NetCut(i));
            }
            // A press counts once.
            crab.controls = crab.controls.held_only();
            // An egg the crab touches is eaten: one more swim stroke for
            // good, and it comes rested.
            // Soft after a moult, it eats nothing (it says so).
            let soft = crab.mover.is_soft();
            for (egg, eaten) in self.level.eggs.iter().zip(&mut crab.eaten) {
                let touched = !*eaten && in_reach(&crab.mover, *egg, &self.tuning);
                if touched && soft {
                    crab.events.too_soft = true;
                } else if touched {
                    *eaten = true;
                    crab.mover.upgrades += 1;
                    crab.mover.stamina += 1.0;
                    crab.events.ate = true;
                }
            }
            // A patch of glowing bacteria it touches: it takes a lump of it
            // home on its back (one big find at a time).
            let t = &self.tuning;
            let (m, ev) = (&mut crab.mover, &mut crab.events);
            for (patch, taken) in self.level.cultures.iter().zip(&mut crab.cultures_taken) {
                if !*taken
                    && self.level.culture_unsealed(*patch)
                    && in_reach(m, *patch, t)
                    && take_up(m, ev, Carry::Culture, t)
                {
                    *taken = true;
                }
            }
            // A shed tooth: the same, to be fitted to the crusher at home.
            for (tooth, taken) in self.level.teeth.iter().zip(&mut crab.teeth_taken) {
                if !*taken && in_reach(m, *tooth, t) && take_up(m, ev, Carry::Tooth, t) {
                    *taken = true;
                }
            }
            // A glass sponge's skeleton, a big find for its back: glass
            // grips at home.
            for (sponge, taken) in self.level.sponges.iter().zip(&mut crab.sponges_taken) {
                if !*taken && in_reach(m, *sponge, t) && take_up(m, ev, Carry::Glass, t) {
                    *taken = true;
                }
            }
            // Shared things (`crate::shared`), gone for everyone once taken.
            // A clam, for the larder: it clings to the shell, with room for
            // a few small things whatever is on its back. Its bed grows
            // another in time.
            let mut reached = Vec::new();
            for (i, clam) in self.level.clams.iter().enumerate() {
                if Some(*clam) == self.level.deep_food() && crab.deep_food != DeepFood::Available {
                    continue;
                }
                if in_reach(m, *clam, t) {
                    reached.push(Thing::Clam(i));
                }
            }
            // Shell grit: the same, to build into the home. Each heap once.
            for (i, grit) in self.level.grit.iter().enumerate() {
                if in_reach(m, *grit, t) {
                    reached.push(Thing::Grit(i));
                }
            }
            // A beaten octopus's den, open now: its midden of old shells is
            // shell grit, a few pieces of it, as many as cling at a time.
            for o in self.enemies.iter().filter_map(|e| e.octopus()) {
                if o.fled && in_reach(m, o.den + Vec2::new(0.0, 4.0), t) {
                    let pieces = t.octopus.den.midden as usize;
                    reached.extend((0..pieces).map(Thing::Midden));
                }
            }
            for thing in reached {
                let slot = crab.mover.clinging.len();
                let given = reach(crab, thing, &mut self.shared, &mut self.net, t);
                if given
                    && matches!(thing, Thing::Clam(i) if self.level.clams.get(i).copied() == self.level.deep_food())
                {
                    crab.deep_food = DeepFood::Carried(slot);
                }
            }
            let (m, ev) = (&mut crab.mover, &mut crab.events);
            // Its cast-off shell, back where it died: what it carried goes
            // back on (whatever there's room for; the rest waits there).
            if crab.fighter.dead.is_none() {
                let mut index = 0;
                let mut retained = 0;
                crab.cast_offs.retain_mut(|off| {
                    let near = in_reach(m, off.pos, t);
                    if !near {
                        off.recoverable = true;
                    }
                    let back = near
                        && off.recoverable
                        && crab.pickup.accepts(off.carrying)
                        && take_up(m, ev, off.carrying, t);
                    if crab.deep_food == DeepFood::Dropped(index) {
                        crab.deep_food = if back {
                            DeepFood::Carried(m.clinging.len() - 1)
                        } else {
                            DeepFood::Dropped(retained)
                        };
                    }
                    index += 1;
                    retained += usize::from(!back);
                    ev.recovered |= back;
                    !back
                });
            }
            // A creature it beat lies where it fell: eating it mends the
            // shell and fills the reserve (crabs are scavengers). Each body
            // once, by one crab (shared).
            if crab.fighter.dead.is_none() {
                let body = combat::body(&crab.mover, &self.tuning);
                let meal = self.enemies.iter().find_map(|e| {
                    let it = Thing::Body {
                        enemy: e.id,
                        deaths: e.deaths,
                    };
                    (e.state == enemy::State::Gone
                        // An octopus gets away (its ink is given at the win,
                        // see `fought`'s callers); a jelly leaves its mesoglea;
                        // a monkey leaves nothing.
                        && e.octo.is_none()
                        && e.kind != Kind::Monkey
                        && self.shared.there(it, &self.tuning)
                        && !e.hurtbox(&self.tuning).intersect(body).is_empty())
                    .then_some((it, e.kind))
                });
                if meal.is_some() && soft {
                    crab.events.too_soft = true;
                } else if let Some((it, kind)) = meal
                    && reach(crab, it, &mut self.shared, &mut self.net, &self.tuning)
                {
                    // Eaten on the spot: the creature's drops come with it.
                    crate::economy::give_drops(crab, kind, &self.tuning, true);
                }
            }
            // A ghost net it presses against: cut, with scissor claws (gone
            // for everyone); without them, it's in the way.
            let mut hauled = false;
            for (i, net) in self
                .level
                .nets
                .iter_mut()
                .enumerate()
                .filter(|(_, n)| !n.cut)
            {
                if against(&crab.mover, net.rect, &self.tuning) {
                    // A one-sided net (a shortcut home) gives way only from
                    // the side its knots are on.
                    // The Silt Galleries' plug is dug open (a held dig),
                    // from below only: no tool, but no way from above.
                    let tool = if net.rect == crate::level::silt_galleries::PLUG {
                        crab.controls.dig_held
                    } else {
                        crab.mover.scissor_claw
                    };
                    if tool && net.cuttable_at(crab.mover.pos) {
                        net.cut = true;
                        crab.events.cut_net = true;
                        // Dug open from below, the crab hauls itself out onto
                        // the shelf beside the hole, not back down the
                        // thousand-unit shaft (#750).
                        hauled |= net.rect == crate::level::silt_galleries::PLUG;
                        if let Some(n) = &mut self.net {
                            n.send(To::Everyone, Msg::NetCut(i));
                        }
                    } else {
                        crab.events.tangled = true;
                    }
                }
            }
            if hauled {
                haul_out_of_plug(&mut crab.mover, &self.level, &self.tuning);
            }
            // A clue it touches: found.
            for (i, (clue, found)) in self
                .level
                .clues
                .iter()
                .zip(&mut crab.clues_found)
                .enumerate()
            {
                if !*found && in_reach(&crab.mover, *clue, &self.tuning) {
                    *found = true;
                    crab.events.found_clue = Some(i);
                }
            }
            // Tucked in at home or in a crevice, the crab rests fully, and
            // that is where it will wake after dying. At home, what it
            // carried in comes off: a clam into the larder, anything else put
            // away by the workbench, to make things from when the player
            // chooses (`crate::craft`). A crevice has no workbench and no
            // larder. How far the home has grown changes how it rests there.
            let build = &self.tuning.build;
            let stage = build.stage(crab.home_grit);
            let hearth = self
                .shared
                .home_pieces
                .contains(&crate::economy::Piece::NoduleHearth);
            crate::rest_points::reach(crab, &self.rest);
            let m = &mut crab.mover;
            let place = self.level.place_at(m.pos);
            if m.tucked_in()
                && let Some(Place::Crevice(i)) = place
            {
                crab.resting = crab.resting.saturating_add(1);
                crab.wakes_at = Some(i);
                if let Some(name) = crate::rest_points::crevice_name(&self.rest, i)
                    && crate::rest_points::mark(&mut crab.reached, name)
                {
                    crab.events.wakes_here = true;
                }
                let mend_after = self.tuning.home_heal_after_ticks;
                rest(
                    m,
                    &mut crab.fighter.vitals,
                    &self.tuning,
                    mend_after,
                    &mut crab.events,
                );
            } else if m.tucked_in() {
                crab.resting = crab.resting.saturating_add(1);
                crab.wakes_at = None;
                let v = &mut crab.fighter.vitals;
                // Stage 1: the doorway shored up, it mends sooner.
                let mend_after = if stage >= 1 {
                    build.mend_after_ticks
                } else {
                    self.tuning.home_heal_after_ticks
                };
                // The nodule hearth's warm stones: it mends sooner still.
                let mend_after = if hearth { mend_after / 2 } else { mend_after };
                rest(m, v, &self.tuning, mend_after, &mut crab.events);
                // Stage 2: a shelf of grit inside, a bigger larder.
                let larder = larder_holds(stage, &self.tuning);
                // Everything it carries comes off at once.
                if let DeepFood::Carried(slot) = crab.deep_food
                    && m.clinging.get(slot) == Some(&Carry::Clam)
                {
                    m.clinging.remove(slot);
                    crab.deep_food = DeepFood::Stored;
                    crab.events.stored = true;
                }
                let load = m.carrying.take().into_iter();
                for thing in load.chain(std::mem::take(&mut m.clinging)) {
                    match thing {
                        Carry::Clam | Carry::Item(Item::Clam) if crab.larder < larder => {
                            crab.larder += 1;
                            crab.events.stored = true;
                        }
                        // The larder is full: the clam goes to the stash as
                        // an item (crafting uses it there), so it never jams
                        // the shell.
                        Carry::Clam | Carry::Item(Item::Clam) => {
                            crab.stash.add(Item::Clam, 1);
                            crab.events.put_away = true;
                            crab.events.larder_full |= crab.events.tucked_in;
                        }
                        thing => {
                            if let Some(kept) = Item::kept(thing) {
                                crab.stash.add(kept, 1);
                                crab.events.put_away = true;
                            }
                        }
                    }
                }
                crab.events.home_grew |= build.stage(crab.home_grit) > stage;
                // Settled in and not well fed, with food in the larder: it
                // cracks a clam open with its crusher and eats it. A bigger
                // shell and reserve for a while, both filled.
                let food = &self.tuning.food;
                // (Not soft after a moult: it eats nothing then.)
                if m.prepared_food.auto_eat
                    && (crab.larder > 0 || crab.deep_food == DeepFood::Stored)
                    && m.well_fed == 0
                    && !m.is_soft()
                    && crab.resting >= food.eat_after_ticks
                {
                    let deep_meal = crab.deep_food == DeepFood::Stored;
                    if deep_meal {
                        crab.deep_food = DeepFood::Eaten;
                    } else {
                        crab.larder -= 1;
                    }
                    // Stage 3: the home grown deep and snug, a meal there
                    // lasts longer (Valheim's comfort, which makes resting
                    // last longer).
                    let snug = if stage >= 3 { build.meal_longer } else { 1.0 };
                    // Survival 5 and 10: a meal lasts longer (`ladder.rs`).
                    let survival = crate::economy::xp::level_for(
                        crab.econ.skills.get(crate::skills::Skill::Survival),
                    );
                    let longer =
                        1.0 + crate::economy::ladder::fed_longer_percent(survival) as f32 / 100.0;
                    m.well_fed = (food.well_fed_ticks as f32 * snug * longer).round() as u32;
                    m.reserve = 1.0;
                    v.health = m.max_shell(&self.tuning);
                    crab.events.ate_clam = true;
                    // Its two empty valves go to the workbench.
                    let valves = self.tuning.craft.valves_per_clam;
                    crab.stash.add(Item::Valve, valves);
                    if deep_meal {
                        crab.adapt_deeper(1500.0);
                    }
                }
            } else {
                crab.resting = 0;
            }
        }
        // The Plunge: its dig, lip, scene and cues; it also marks which
        // crabs nothing may reach, before any hunter moves.
        let moments = crate::plunge::step_all(
            &mut self.crabs,
            &self.level,
            &self.tuning,
            crate::plunge::places(),
        );
        for (crab, moment) in moments {
            let cue = match moment {
                crate::plunge::Moment::Silt => cues::Cue::PlungeSilt { crab },
                crate::plunge::Moment::Roar => cues::Cue::PlungeRoar { crab },
                crate::plunge::Moment::Tone => cues::Cue::PlungeTone { crab },
            };
            self.sound_cues.emit(self.tick + 1, cue);
        }
        // A crab in an octopus's ink cloud is blinded.
        let clouds: Vec<Vec2> = self
            .enemies
            .iter()
            .filter_map(|e| e.octopus()?.ink.map(|i| i.at))
            .collect();
        let (r, t) = (self.tuning.octopus.ink.radius, &self.tuning);
        for c in self.crabs.iter_mut().filter(|c| !c.remote) {
            let middle = c.mover.pos + Vec2::new(0.0, c.mover.height(t) / 2.0);
            c.fighter.blinded = clouds.iter().any(|at| at.distance(middle) <= r);
        }
        // Ownership is snapshotted separately at each stage: a hit or enemy
        // step can change authority before the next stage. Reuse its storage
        // without carrying the earlier decisions forward.
        let mut runs = std::mem::take(&mut self.ownership_scratch);
        self.claws_meet_enemies(&mut runs);
        crate::alarm_jelly::attract(&mut self.enemies, &self.tuning, &self.level);
        let animals: Vec<enemy::AnimalPrey> = if self.level.cells.is_some() {
            self.enemies
                .iter()
                .filter(|e| {
                    e.kind != Kind::Fixture
                        && e.kind != Kind::AlarmJelly
                        && e.state != enemy::State::Gone
                        && !e.held
                        && !e.dropping()
                })
                .map(|e| enemy::AnimalPrey {
                    id: e.id,
                    pos: e.pos,
                    body: e.hurtbox(&self.tuning),
                    animal_target: e.animal_target,
                })
                .collect()
        } else {
            Vec::new()
        };
        let mut animal_bites = Vec::new();
        self.runs_each(&mut runs);
        for (e, &runs) in self.enemies.iter_mut().zip(&runs) {
            let previous = e.pos;
            let previous_tell = (e.state, e.state_tick);
            // Correct existing rock overlaps without allowing normal travel
            // through walls; move loose grains rather than deleting them.
            let local_animal = self.level.cells.is_some()
                && matches!(e.kind, Kind::Mantis | Kind::Snapper | Kind::Moray)
                && self
                    .level
                    .cells
                    .as_ref()
                    .is_some_and(|cells| cells.contains_world(e.pos.x, e.pos.y))
                && e.state != enemy::State::Gone
                && !e.held
                && e.vitals.hitstop == 0;
            let recovering = local_animal && enemy::recover_from_rock(e, &self.level, &self.tuning);
            if local_animal
                && !recovering
                && self.tick.is_multiple_of(4)
                && let Some(cells) = self.level.cells.as_mut()
            {
                let (width, height) = e.kind.tuning(&self.tuning).body;
                let half = width * 0.325;
                let embedded = cells.game_movement_blocked(
                    e.pos.x - half,
                    e.pos.y + 1.0,
                    e.pos.x + half,
                    e.pos.y + height * 0.85,
                    0.0,
                );
                if embedded && cells.clear_animal_upward(e.pos.x, e.pos.y, half, height * 0.85) {
                    e.pos.y += crate::underwater::GAME_CELL;
                }
            }
            let blows = if recovering {
                Vec::new()
            } else {
                let bounded_region = regional_rng.is_some();
                let rng = match regional_rng.as_deref_mut() {
                    Some(streams) => streams
                        .entry(e.id)
                        .or_insert_with(|| Rng::new(SEED ^ u64::from(e.id))),
                    None => &mut self.rng,
                };
                enemy::step(
                    e,
                    &mut self.crabs,
                    &self.tuning,
                    &self.level,
                    rng,
                    &animals,
                    bounded_region,
                )
            };
            self.sound_cues
                .enemy(self.tick + 1, e, previous_tell, &self.tuning);
            if self.level.cells.is_some()
                && e.kind == Kind::Moray
                && e.state == enemy::State::Attack
                && !e.animal_struck
                && let Some(prey) = e
                    .animal_target
                    .and_then(|id| animals.iter().find(|a| a.id == id))
            {
                let (centre, radius) = e.strike_circle(&self.tuning);
                let clear = crate::navigation::clear_line(e.pos, prey.pos, &|p| {
                    enemy::swimmer_blocked(
                        &self.level,
                        p,
                        self.tuning.moray.body.0 * 0.5,
                        self.tuning.moray.body.1,
                    )
                });
                // Test the mouth's starting position as well as its lunge:
                // a close prey can overlap the jaws before they extend.
                let mouth = Vec2::new(
                    e.head_x(&self.tuning),
                    e.pos.y + self.tuning.moray.strike.height,
                );
                if clear
                    && (enemy::circle_meets(centre, radius, prey.body)
                        || enemy::circle_meets(mouth, radius, prey.body))
                {
                    e.animal_struck = true;
                    let strike = &self.tuning.moray.strike;
                    let hit = Hit {
                        damage: strike.damage,
                        poise: strike.poise,
                        source: Source::Enemy(e.id),
                        hitstop: strike.hitstop_ticks,
                        ..Hit::default()
                    };
                    animal_bites.push((e.id, prey.id, e.pos.x, hit));
                }
            }
            // A clear crevice does not rise with passing grains. It can
            // follow excavated support downward or rise out of an obstruction.
            if e.kind == Kind::Moray
                && self.tick.is_multiple_of(4)
                && let Some(cells) = self.level.cells.as_ref()
                && cells.contains_world(e.home.x, e.home.y)
                && let Some(surface) = cells.spawn_surface(
                    &self.level,
                    e.home.x,
                    self.tuning.moray.body.0 * 0.5,
                    self.tuning.moray.body.1,
                    e.home.y + 80.0,
                )
                && (surface < e.home.y
                    || enemy::swimmer_blocked(
                        &self.level,
                        e.home,
                        self.tuning.moray.body.0 * 0.5,
                        self.tuning.moray.body.1,
                    ))
            {
                e.home.y = surface;
            }
            if self.tick.is_multiple_of(4)
                && let Some(cells) = self.level.cells.as_mut()
                && cells.contains_world(e.pos.x, e.pos.y)
            {
                let movement = (e.pos - previous) / crate::underwater::GAME_CELL;
                if movement.length_squared() > 0.0025 {
                    let (x, y) = cells.local_cell(e.pos.x, e.pos.y);
                    cells.react_to_swim(x, y, movement.x * 2.0, movement.y * 2.0);
                    cells.stir(x, y, movement.x * 0.45, movement.y * 0.45);
                }
            }
            let Some(net) = &mut self.net else {
                continue;
            };
            if runs {
                // It hunts a crab on another device now, or nobody: that
                // device (or the host's) runs it from here on.
                if e.target != e.runner {
                    e.runner = e.target;
                    e.handovers += 1;
                    let enemy = e.clone();
                    net.send(
                        To::Everyone,
                        Msg::Handover {
                            at: self.tick,
                            enemy,
                        },
                    );
                }
            } else {
                // Our crabs judged this copy's blows; its runner hears how.
                for (crab, outcome) in blows {
                    net.tell(e.id, crab, self.tick);
                    net.send(
                        runner_of(e),
                        Msg::Blow {
                            enemy: e.id,
                            crab,
                            outcome,
                        },
                    );
                }
            }
        }
        // Resolve predator bites after the stable iteration, so an animal can
        // be both a hunter and prey without aliasing or order-dependent scans.
        for (attacker, victim, from_x, hit) in animal_bites {
            if let Some(prey) = self
                .enemies
                .iter_mut()
                .find(|e| e.id == victim && e.state != enemy::State::Gone)
            {
                // A concealed animal reacts as the predator reaches its hole.
                if prey.hidden(&self.tuning) {
                    let notice = prey.kind.tuning(&self.tuning).notice_ticks;
                    prey.enter_now(enemy::State::Notice, notice);
                }
                let result = prey.takes(&hit, from_x, &self.tuning);
                if result.is_some_and(|took| took.died) {
                    // The moray eats its catch: use the same shared body
                    // bookkeeping as a crab, so no duplicate meal is left.
                    self.shared.take(
                        Thing::Body {
                            enemy: victim,
                            deaths: prey.deaths,
                        },
                        &self.tuning,
                    );
                }
                if result.is_some()
                    && let Some(hunter) = self.enemies.iter_mut().find(|e| e.id == attacker)
                {
                    hunter.landed = true;
                    hunter.vitals.hitstop = hunter.vitals.hitstop.max(hit.hitstop);
                }
            }
        }
        for (crab, before) in self.crabs.iter_mut().zip(health_before) {
            if crab.remote {
                continue;
            }
            // A blow that landed wears the body plating by one.
            if crab.events.hurt && crab.econ.wear_plating() {
                crab.sync_econ();
            }
            let c = crab.controls;
            let stationary = crab.mover.pos.distance_squared(crab.prev_pos) < 0.000001
                && c.walk == 0.0
                && !c.jump_held
                && !c.dodge_held
                && !c.dig_held
                && !c.smash_held
                && !c.block_held;
            let eligible = crab.fighter.dead.is_none()
                && !crab.mover.is_soft()
                && crab.mover.shelter == Shelter::Out
                && crab.fighter.vitals.hitstop == 0;
            let damaged = crab.fighter.vitals.health < before;
            if let Some(kind) = crab.eating.tick(
                &mut crab.mover.prepared_food,
                c.eat_held,
                stationary,
                damaged,
                eligible,
            ) {
                crab.events.ate_portion = true;
                crab.eat_portion(kind, &self.tuning);
            }
        }
        // A monkey that has gone has gone (its last updates have passed).
        self.enemies.retain(|e| {
            !(e.kind == Kind::Monkey
                && e.state == enemy::State::Gone
                && e.state_tick >= crate::codes::MONKEY_LINGER)
        });
        self.gather_step();
        self.dig_step();
        self.pin_step();
        self.guide_step();
        self.goals_step();
        // Each crab's memory: what it sees now is seen.
        if self
            .tick
            .is_multiple_of(self.tuning.memory.step_ticks as u64)
        {
            for c in self.crabs.iter_mut().filter(|c| !c.remote) {
                let sight = c.mover.lantern_sight(&self.tuning);
                c.memory
                    .step_with_sight(sight, &self.level, &self.enemies, &self.tuning);
                c.memory.note_nodes(
                    sight,
                    &self.placed_nodes,
                    &self.shared.nodes,
                    &self.level,
                    &self.tuning.memory,
                );
            }
        }
        self.step_cues();
        if let Some(at) = crate::bone_hall::step(
            self.tick + 1,
            &self.level,
            &self.tuning,
            &mut self.crabs,
            &mut self.bone_hall,
        ) {
            self.sound_cues.emit(self.tick + 1, cues::Cue::Seep { at });
        }
        self.watchers.step(self.tick, &self.crabs, &self.tuning);
        self.tick += 1;
        self.send_updates(&mut runs);
        runs.clear();
        // Keep ordinary enemy lists warm, but do not retain an exceptional
        // roster forever. Snapshot values must never survive as authority.
        if runs.capacity() <= 4096 {
            self.ownership_scratch = runs;
        }
        true
    }

    /// Co-op: note what happened to this device's crabs, and every
    /// [`net::SEND_EVERY`] ticks send the state of everything it runs.
    fn send_updates(&mut self, runs: &mut Vec<bool>) {
        let Some(net) = &mut self.net else {
            return;
        };
        for c in self.crabs.iter().filter(|c| !c.remote) {
            match net.unsent.iter_mut().find(|u| u.0 == c.id) {
                Some(u) => u.1.merge(c.events),
                None => net.unsent.push((c.id, c.events)),
            }
        }
        if !self.tick.is_multiple_of(net::SEND_EVERY) {
            return;
        }
        runs.clear();
        runs.extend(
            self.enemies
                .iter()
                .map(|e| runs_here(net.host, &self.crabs, e)),
        );
        let at = self.tick;
        for c in self.crabs.iter().filter(|c| !c.remote) {
            let events = net
                .unsent
                .iter_mut()
                .find(|u| u.0 == c.id)
                .map(|u| std::mem::take(&mut u.1))
                .unwrap_or_default();
            let crab = CrabState {
                ribbon: c.royal.wearing,
                id: c.id,
                mover: c.mover.clone(),
                fighter: c.fighter.clone(),
                events,
            };
            net.send(To::Everyone, Msg::Crab { at, crab });
        }
        for (e, _) in self
            .enemies
            .iter()
            .zip(runs.iter())
            .filter(|(_, runs)| **runs)
        {
            let enemy = e.clone();
            net.send(To::Everyone, Msg::Enemy { at, enemy });
        }
    }

    /// Each crab's claw aims at what it can reach; its blow, while it is out,
    /// strikes the enemies it overlaps (each once per swing).
    fn claws_meet_enemies(&mut self, runs_each: &mut Vec<bool>) {
        self.runs_each(runs_each);
        let t = &self.tuning;
        for crab in self.crabs.iter_mut().filter(|c| !c.remote) {
            let targets = self.enemies.iter().filter(|e| e.hittable(t));
            crab.fighter
                .aim(&crab.mover, t, targets.map(|e| (e.id, e.hurtbox(t))));
            let Some(hitbox) = crab.fighter.strike_area(&crab.mover, t) else {
                continue;
            };
            let f = &mut crab.fighter;
            let swing = f.swing.as_mut().expect("a hitbox means a swing");
            let c = swing.claw.tuning(t);
            let strength = swing.strength();
            // Bulked up, the crusher hits far harder and throws far further.
            let (hulk, thrown) = if crab.mover.hulk && swing.claw == crate::combat::Claw::Crusher {
                (t.hulk.smash_damage, t.hulk.smash_knockback)
            } else {
                (1.0, 1.0)
            };
            let boost = strength * hulk * if swing.counter { t.counter_damage } else { 1.0 };
            // The Fighting skill: each level hits a little harder.
            let skill = crab.mover.claw_strength(t);
            // The heavy crusher (a feat): its blows break poise harder, and a
            // full charge cracks brittle rock (gone for everyone).
            let heavy = swing.claw == crate::combat::Claw::Crusher
                && crab.mover.has(crate::moult::Feat::HeavyCrusher);
            let shake = if heavy {
                crusher_shake(&crab.mover, t)
            } else {
                1.0
            };
            if heavy && swing.fully_charged() {
                for (i, rock) in self.level.brittle.iter_mut().enumerate() {
                    if !rock.cracked
                        && !hitbox.intersect(rock.rect).is_empty()
                        && crate::chimney::may_crack(rock.rect, crab.mover.pos)
                    {
                        rock.cracked = true;
                        crab.events.cracked_rock = true;
                        if let Some(n) = &mut self.net {
                            n.send(To::Everyone, Msg::RockCracked(i));
                        }
                    }
                }
            }
            let hitstop = if swing.counter {
                c.hitstop_ticks.max(t.counter_hitstop_ticks)
            } else {
                c.hitstop_ticks
            };
            // A harder blow (momentum, a charge) holds the freeze longer.
            let hitstop = (hitstop as f32 * strength).round() as u32;
            let mut landed = false;
            for (e, &runs) in self.enemies.iter_mut().zip(runs_each.iter()) {
                if swing.hits.contains(&e.id) {
                    continue;
                }
                let Some(part) = e.meets(hitbox, t) else {
                    continue;
                };
                // Scissor claws cut soft parts (an octopus's arm) deeper.
                let cut = if crab.mover.scissor_claw
                    && swing.claw == crate::combat::Claw::Cutter
                    && matches!(part, enemy::Part::Arm(_))
                {
                    t.scissor_cut
                } else {
                    1.0
                };
                let hit = Hit {
                    damage: c.damage * boost * skill * cut,
                    poise: c.poise * boost * shake,
                    knockback: Vec2::new(f.facing * c.knockback.0, c.knockback.1)
                        * strength
                        * thrown,
                    hitstop,
                    ..Hit::new(0.0, 0.0, Source::Crab(crab.id))
                };
                // A counter smash with a crusher that crushes: it clamps on
                // (only an enemy run here; elsewhere it's a plain blow).
                if runs
                    && e.kind != Kind::AlarmJelly
                    && swing.counter
                    && swing.claw == crate::combat::Claw::Crusher
                    && t.crush.is_some()
                    && f.crush.is_none()
                    && part == enemy::Part::Body
                {
                    swing.hits.push(e.id);
                    e.held = true;
                    e.vel_x = 0.0;
                    f.crush = Some(crate::combat::Crush {
                        target: e.id,
                        tick: 0,
                        cracks: 0,
                    });
                    f.vitals.hitstop = f.vitals.hitstop.max(c.hitstop_ticks);
                    e.vitals.hitstop = e.vitals.hitstop.max(c.hitstop_ticks);
                    crab.events.struck = true;
                    crab.events.hulk_blow = crab
                        .mover
                        .hulk
                        .then_some((self.tick % crate::codes::COMIC_WORDS) as u8);
                    crab.events.seized = true;
                    crab.mover.vel.x = 0.0; // planted, gripping
                    continue;
                }
                let health = e.health_left();
                let countered = swing.counter;
                if let Some(took) = e.takes_at(part, &hit, crab.mover.pos.x, t) {
                    let levelled =
                        fought(&mut crab.mover, health - e.health_left(), took, e.kind, t);
                    if took.died && !crab.remote {
                        crab.econ
                            .guide
                            .note(crate::economy::guide::Note::Beat(e.kind));
                    }
                    crab.events.levelled = crab.events.levelled.or(levelled);
                    if countered && took.died {
                        let proven = crab.mover.prove(Skill::Fighting);
                        crab.events.proven = crab.events.proven.or(proven);
                    }
                    // Run elsewhere: shown here at once, applied there when
                    // the message arrives.
                    if !runs && let Some(net) = &mut self.net {
                        net.tell(e.id, crab.id, self.tick);
                        net.send(
                            runner_of(e),
                            Msg::HitEnemy {
                                by: crab.id,
                                enemy: e.id,
                                part,
                                hit,
                                from_x: crab.mover.pos.x,
                            },
                        );
                    }
                    swing.hits.push(e.id);
                    f.vitals.hitstop = f.vitals.hitstop.max(hitstop);
                    crab.events.struck = true;
                    crab.events.hulk_blow = crab
                        .mover
                        .hulk
                        .then_some((self.tick % crate::codes::COMIC_WORDS) as u8);
                    landed = true;
                }
            }
            // Bouncing off what it struck: back, or up (it moves once the
            // freeze is over). Not while crushing it.
            if landed && f.crush.is_none() {
                let m = &mut crab.mover;
                if c.recoil > 0.0 {
                    m.vel.x = -f.facing * c.recoil;
                }
                if c.hop > 0.0 {
                    m.vel.y = m.vel.y.max(c.hop);
                    m.grounded = false;
                }
            }
        }
    }

    /// Start writing down player 0's controls, from this tick on, so they can
    /// be replayed later. Call this before the first tick: a replay starts
    /// from a crab standing still.
    pub fn start_recording(&mut self) {
        self.start_recording_impl(None, None);
    }

    /// A serialized terrain checkpoint that can be compressed off-thread for
    /// a resumed recording. Pause simulation until the result is installed;
    /// installation rejects a checkpoint that no longer matches the world.
    pub fn recording_terrain_bytes(&self) -> Option<Vec<u8>> {
        if self.tick == 0 {
            return None;
        }
        Recorder::cell_start_bytes(self.level.cells.as_ref()?)
    }

    /// Start a resumed cellular recording using zlib-compressed bytes returned
    /// by a worker. Malformed, stale, or mismatching data leaves recording
    /// disabled; the same reconstruction checks as `start_recording` apply.
    pub fn start_recording_with_compressed_terrain(&mut self, packed: &[u8]) -> bool {
        if self.tick == 0 || self.level.cells.is_none() {
            self.recorder = None;
            return false;
        }
        self.start_recording_impl(Some(packed), None);
        self.recorder.is_some()
    }

    /// Reuse a checkpoint already validated while loading a save. The token
    /// is rejected if the terrain or clock has changed since it was decoded.
    pub fn start_recording_with_verified_terrain(
        &mut self,
        verified: &crate::VerifiedCellStart,
    ) -> bool {
        if self.tick == 0 || self.level.cells.is_none() {
            self.recorder = None;
            return false;
        }
        self.start_recording_impl(None, Some(verified));
        self.recorder.is_some()
    }

    fn start_recording_impl(
        &mut self,
        compressed_terrain: Option<&[u8]>,
        verified: Option<&crate::VerifiedCellStart>,
    ) {
        // A saved cellular session can start after tick zero. Arbitrary
        // mid-session recordings would also need enemy, RNG, and transient
        // player state; accept only a reproducible pre-population startup.
        let resumed_cells = self.level.cells.is_some() && self.tick != 0;
        if resumed_cells
            && (self.net.is_some()
                || !self.enemies.is_empty()
                || self.next_enemy != 0
                || self.crabs.len() != 1
                || self.crabs[0].id != PlayerId(0)
                || self.crabs[0].remote
                || self.rng != Rng::new(SEED))
        {
            self.recorder = None;
            return;
        }
        let start = self
            .crabs
            .iter()
            .find(|c| !c.remote)
            .map_or(crate::level::SPAWN, |c| c.mover.pos);
        let mut rec = Recorder::new(start, self.tick, &self.tuning);
        if self.level.cells.is_some() {
            rec.note_cellular();
            let records = self.salvage_records();
            if !crate::salvage::valid_records(&records) {
                self.recorder = None;
                return;
            }
            rec.note_salvage_start(records);
            if let Some(run) = &self.canyon {
                if !run.complete() {
                    self.recorder = None;
                    return;
                }
                rec.note_canyon_start(run.records());
            }
        }
        // Progress brought back from a save goes with it, so the replay
        // starts the crab as it was (a fresh crab needs nothing).
        if let Some(p) = self
            .crabs
            .iter()
            .find(|c| !c.remote)
            .and_then(|c| self.progress(c.id))
            && p != self.fresh_progress()
        {
            rec.note_progress(p);
        }
        if self.feel != Feel::default() {
            rec.note_feel(self.tick, self.feel);
        }
        if resumed_cells {
            let Some(terrain) = &self.level.cells else {
                self.recorder = None;
                return;
            };
            let terrain_noted = match (verified, compressed_terrain) {
                (Some(token), _) if token.matches(terrain, self.tick) => {
                    rec.note_verified_cell_start(token);
                    true
                }
                (Some(_), _) => false,
                (None, Some(packed)) => rec.note_compressed_cell_start(packed, self.tick),
                (None, None) => rec.note_cell_start(terrain, self.tick),
            };
            if !terrain_noted || !rec.note_memory(&self.crabs[0].memory) {
                self.recorder = None;
                return;
            }
            // Verify the actual player/shared state is the state the replay
            // format reconstructs. Never claim an exact replay otherwise.
            let replay = rec.replay(self.tick);
            let mut restored = Sim::with_one_crab(start);
            if let Some(token) = verified
                && !replay.prepare_start_with_terrain(&mut restored, token.world.clone())
            {
                self.recorder = None;
                return;
            }
            replay.apply_at(&mut restored);
            if !self.matches_recording_start(&restored, verified.is_none()) {
                self.recorder = None;
                return;
            }
        }
        self.recorder = Some(rec);
    }

    /// Compare the exact replay start without formatting millions of terrain
    /// values into debug strings twice. Terrain uses the complete checkpoint
    /// bytes, including streamed-out chunks and the bit patterns of floats.
    /// The other fields use the same representation as `state_hash`; memory
    /// is checked separately because it is intentionally omitted from that
    /// hash. Pending controls, also omitted by `state_hash`, do not affect the
    /// recorded initial state.
    fn matches_recording_start(&self, other: &Self, check_terrain: bool) -> bool {
        let crabs = |sim: &Self| -> Vec<SimCrab> {
            sim.crabs
                .iter()
                .map(|c| SimCrab {
                    controls: Controls::default(),
                    ..c.clone()
                })
                .collect()
        };
        if self.canyon != other.canyon
            || self.salvage != other.salvage
            || self.tick != other.tick
            || self.crabs.len() != other.crabs.len()
            || self
                .crabs
                .iter()
                .zip(&other.crabs)
                .any(|(a, b)| a.memory != b.memory)
            || format!(
                "{:?} {:?} {:?} {:?}",
                crabs(self),
                self.enemies,
                self.rng,
                self.shared
            ) != format!(
                "{:?} {:?} {:?} {:?}",
                crabs(other),
                other.enemies,
                other.rng,
                other.shared
            )
        {
            return false;
        }
        if !check_terrain {
            return true;
        }
        match (&self.level.cells, &other.level.cells) {
            (Some(a), Some(b)) => {
                let a = postcard::to_allocvec(&a.checkpoint());
                let b = postcard::to_allocvec(&b.checkpoint());
                matches!((a, b), (Ok(a), Ok(b)) if a == b)
            }
            (None, None) => true,
            _ => false,
        }
    }

    /// The recording so far, as a replay (or nothing if none is running). A recording started before the first
    /// tick also carries the state hash now, which playing it again must reproduce.
    pub fn recording(&self) -> Option<crate::Replay> {
        self.recorder.as_ref().map(|r| crate::Replay {
            hash: (r.first_tick == 0 || r.has_cell_start()).then(|| self.state_hash()),
            ..r.replay(self.tick)
        })
    }

    /// Whether this session can provide a replay, without hashing or cloning
    /// its potentially large world.
    pub fn is_recording(&self) -> bool {
        self.recorder.is_some()
    }

    /// Report attachment with the same recorded inputs and events as F9.
    /// Cellular reports omit the final hash: formatting the entire terrain
    /// can block or exhaust a phone when the form opens.
    pub fn recording_for_report(&self) -> Option<crate::Replay> {
        if self.level.cells.is_none() {
            return self.recording();
        }
        self.recorder.as_ref().map(|r| crate::Replay {
            hash: None,
            ..r.replay(self.tick)
        })
    }

    /// Size of a resumed replay's encoded terrain without cloning the replay
    /// or hashing the world. Reports can refuse oversized payloads cheaply.
    pub fn recording_cell_start_len(&self) -> Option<usize> {
        self.recorder.as_ref().and_then(Recorder::cell_start_len)
    }

    /// A fingerprint of the whole world's state. Two runs whose fingerprints
    /// match ended up in exactly the same state, down to the last bit of
    /// every number.
    ///
    /// The controls handed to the crabs for the next tick are left out: they
    /// are what the players want, not what the world is, until a tick uses
    /// them. (The game hands input over after a frame's ticks and can save a
    /// replay in that same frame; the replay only carries controls a tick
    /// used.)
    pub fn state_hash(&self) -> u64 {
        #[cfg(test)]
        STATE_HASH_CALLS.with(|calls| calls.set(calls.get() + 1));
        self.state_hash_streamed()
    }

    /// Stream the exact replay hash bytes without allocating the terrain's
    /// potentially enormous Debug string. Both hash entrypoints use this path.
    pub fn state_hash_streamed(&self) -> u64 {
        use std::fmt::Write as _;
        struct Sink(u64);
        impl std::fmt::Write for Sink {
            fn write_str(&mut self, value: &str) -> std::fmt::Result {
                self.0 = crate::hash::fnv1a_extend(self.0, value.as_bytes());
                Ok(())
            }
        }
        let crabs: Vec<SimCrab> = self
            .crabs
            .iter()
            .map(|c| SimCrab {
                controls: Controls::default(),
                ..c.clone()
            })
            .collect();
        // Debug includes every field and formats each f32 exactly, so new
        // state fields automatically contribute to the hash.
        let mut sink = Sink(fnv1a(b""));
        let _ = write!(
            sink,
            "{} {:?} {:?} {:?} {:?}",
            self.tick, crabs, self.enemies, self.rng, self.shared
        );
        if let Some(canyon) = &self.canyon {
            let _ = write!(sink, " {canyon:?}");
        }
        if let Some(salvage) = &self.salvage {
            let _ = write!(sink, " {salvage:?}");
        }
        if let Some(streams) = &self.owned_rng {
            let _ = write!(sink, " {streams:?}");
        }
        if let Some(cells) = &self.level.cells {
            let _ = write!(sink, " {cells:?}");
        }
        let _ = write!(sink, " {:?}", self.watchers);
        sink.0
    }

    /// One line of state per crab, for the headless runner's `--dump`.
    pub fn snapshots(&self) -> impl Iterator<Item = Snapshot> + '_ {
        self.crabs.iter().map(|c| Snapshot {
            tick: self.tick,
            t: self.time(),
            player: c.id.0,
            x: c.mover.pos.x,
            y: c.mover.pos.y,
            vx: c.mover.vel.x,
            vy: c.mover.vel.y,
            grounded: c.mover.grounded,
            state: c.mover.activity(),
            events: c.events.names(),
            landed_speed: c.events.landed,
            health: c.fighter.vitals.health,
            poise: c.fighter.vitals.poise,
            combat: c.fighter.status(&self.tuning),
            aim: c.fighter.swing.as_ref().map_or(0.0, |s| s.aim),
        })
    }
}

/// An enemy's state after a tick, as written by `--dump` (one JSON line each).
#[derive(Clone, Debug, Serialize)]
pub struct EnemySnapshot {
    pub tick: u64,
    pub t: f64,
    pub enemy: u32,
    pub kind: &'static str,
    /// Its state machine: idle, notice, approach, tell, attack, ...
    pub state: &'static str,
    /// The finer part: rear / cocked / recock in the tell, burrowed, ...
    pub phase: &'static str,
    /// Ticks into the state (1 on its first tick).
    pub state_tick: u32,
    pub health: f32,
    pub poise: f32,
    pub x: f32,
    pub facing: f32,
    /// An octopus's arms, a letter each (`crate::octopus::ArmState::letter`).
    #[serde(skip_serializing_if = "String::is_empty")]
    pub arms: String,
}

impl Sim {
    /// This tick's `--dump` lines: one JSON line per crab, then one per
    /// enemy.
    pub fn dump_lines(&self) -> Vec<String> {
        let crabs = self.snapshots().map(|s| serde_json::to_string(&s));
        let enemies = self.enemy_snapshots().map(|s| serde_json::to_string(&s));
        crabs
            .chain(enemies)
            .map(|line| line.expect("snapshots always serialise"))
            .collect()
    }

    /// One line of state per enemy, for `--dump`.
    pub fn enemy_snapshots(&self) -> impl Iterator<Item = EnemySnapshot> + '_ {
        self.enemies.iter().map(|e| EnemySnapshot {
            tick: self.tick,
            t: self.time(),
            enemy: e.id,
            kind: e.kind.name(),
            state: e.state.name(),
            phase: e.phase(&self.tuning),
            state_tick: e.state_tick,
            health: e.vitals.health,
            poise: e.vitals.poise,
            x: e.pos.x,
            facing: e.facing,
            arms: e.octopus().map(|o| o.arm_letters()).unwrap_or_default(),
        })
    }
}

/// A crab's state after a tick, as written by `--dump` (one JSON line each).
#[derive(Clone, Debug, Serialize)]
pub struct Snapshot {
    pub tick: u64,
    /// Game time in seconds.
    pub t: f64,
    pub player: u32,
    pub x: f32,
    pub y: f32,
    pub vx: f32,
    pub vy: f32,
    pub grounded: bool,
    /// What it's doing: idle, walking, crouching, rising, falling, dodging.
    pub state: &'static str,
    /// What happened this tick: crouched, jumped, paddled, landed, dodged.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub events: Vec<&'static str>,
    /// How fast it hit the floor, if it landed this tick.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub landed_speed: Option<f32>,
    pub health: f32,
    pub poise: f32,
    /// Fighting: staggered, dead, knocked, or a swing and its phase
    /// ("smash windup"); empty when none.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub combat: String,
    /// Where a swing's claw is aimed: units up (> 0) or down (< 0); left
    /// out when straight.
    #[serde(skip_serializing_if = "is_zero")]
    pub aim: f32,
}

fn is_zero(v: &f32) -> bool {
    *v == 0.0
}

/// The crusher clamped on an enemy: hold it, squeeze cracks into it at
/// even steps, then let go with the counter's full blow. Lets go early,
/// with no blow, if the crab is knocked, staggered or killed, or the enemy
/// is gone.
fn crush(crab: &mut SimCrab, enemies: &mut [Enemy], t: &Tuning, ev: &mut StepEvents) {
    let f = &mut crab.fighter;
    let (Some(cr), Some(ct)) = (&mut f.crush, t.crush) else {
        return;
    };
    let Some(e) = enemies.iter_mut().find(|e| e.id == cr.target) else {
        f.crush = None;
        return;
    };
    let broken = f.knocked > 0 || f.vitals.stagger > 0 || f.dead.is_some();
    if broken || !e.hittable(t) {
        e.held = false;
        f.crush = None;
        return;
    }
    cr.tick += 1;
    let step = (ct.ticks / (ct.cracks + 1)).max(1);
    let source = Source::Crab(crab.id);
    if cr.tick < ct.ticks && cr.tick.is_multiple_of(step) && cr.cracks < ct.cracks {
        cr.cracks += 1;
        e.cracks += 1;
        let squeeze = Hit {
            hitstop: ct.crack_hitstop,
            ..Hit::new(ct.crack_damage * crab.mover.claw_strength(t), 0.0, source)
        };
        let health = e.vitals.health;
        if let Some(took) = e.takes(&squeeze, crab.mover.pos.x, t) {
            let levelled = fought(&mut crab.mover, health - e.vitals.health, took, e.kind, t);
            if took.died && !crab.remote {
                crab.econ
                    .guide
                    .note(crate::economy::guide::Note::Beat(e.kind));
            }
            ev.levelled = ev.levelled.or(levelled);
        }
        f.vitals.hitstop = f.vitals.hitstop.max(ct.crack_hitstop);
        ev.cracked = true;
    }
    if cr.tick >= ct.ticks || !e.hittable(t) {
        e.held = false;
        f.crush = None;
        let Some(s) = &mut f.swing else { return };
        let c = s.claw.tuning(t);
        let (hulk, thrown) = if crab.mover.hulk {
            (t.hulk.smash_damage, t.hulk.smash_knockback)
        } else {
            (1.0, 1.0)
        };
        let strength = s.strength() * t.counter_damage * hulk;
        let blow = Hit {
            damage: c.damage * strength * crab.mover.claw_strength(t),
            poise: c.poise * strength * crusher_shake(&crab.mover, t),
            knockback: Vec2::new(f.facing * c.knockback.0, c.knockback.1)
                * s.strength()
                * 1.5
                * thrown,
            hitstop: t.counter_hitstop_ticks,
            ..Hit::new(0.0, 0.0, source)
        };
        let health = e.vitals.health;
        if let Some(took) = e.takes(&blow, crab.mover.pos.x, t) {
            let levelled = fought(&mut crab.mover, health - e.vitals.health, took, e.kind, t);
            if took.died && !crab.remote {
                crab.econ
                    .guide
                    .note(crate::economy::guide::Note::Beat(e.kind));
            }
            ev.levelled = ev.levelled.or(levelled);
            // The crush is a counter's: beating a creature with it proves
            // the fighter.
            if took.died {
                ev.proven = ev.proven.or(crab.mover.prove(Skill::Fighting));
            }
        }
        f.vitals.hitstop = f.vitals.hitstop.max(t.counter_hitstop_ticks);
        // Straight into the recovery.
        s.tick = s.windup_len() + c.active_ticks + 1;
        ev.crushed = true;
    }
}

/// The Fighting skill grows with a blow that took `dealt` health off a
/// creature, and more if it beat it. Returns the skill if it went up a level.
fn fought(m: &mut Mover, dealt: f32, took: combat::Took, kind: Kind, t: &Tuning) -> Option<Skill> {
    let win = if took.died {
        crate::economy::win_xp(kind, t)
    } else {
        0.0
    };
    if took.died && kind == Kind::Octopus {
        // The octopus jets off leaving no body: the crab that beat it keeps
        // the ink it left behind (an economy drop), room permitting.
        for item in crate::economy::items::drops_of(kind) {
            m.take_up(crate::physics::Carry::Item(item), t);
        }
    }
    m.earn(Skill::Fighting, dealt * t.fight_xp_per_damage + win, t)
}

/// Tucked in, a crab rests fully: strokes and reserve refilled, and the
/// shell mended once it has been `mend_after` ticks unhit.
fn rest(m: &mut Mover, v: &mut combat::Vitals, t: &Tuning, mend_after: u32, ev: &mut StepEvents) {
    let full = m.strokes(t) as f32;
    let whole = m.max_shell(t);
    let mend = v.health < whole && v.unhit >= mend_after;
    if m.reserve < 1.0 || m.stamina < full || mend {
        m.reserve = 1.0;
        m.stamina = full;
        if mend {
            v.health = whole;
        }
        ev.rested = true;
    }
}

/// How many clams the larder of a home grown to `stage` holds.
pub fn larder_holds(stage: u32, t: &Tuning) -> u32 {
    if stage >= 2 {
        t.build.larder
    } else {
        t.food.larder
    }
}

/// The clock on food: taken clam beds grow back, and being well fed wears
/// off (the shell and reserve shrink back to plain, keeping what they can).
fn food_timers(crab: &mut SimCrab, t: &Tuning, ev: &mut StepEvents) {
    let m = &mut crab.mover;
    if m.well_fed == 0 {
        return;
    }
    let reserve = m.reserve * m.reserve_strokes(t);
    m.well_fed -= 1;
    if m.well_fed == 0 {
        m.reserve = (reserve / m.reserve_strokes(t)).min(1.0);
        let v = &mut crab.fighter.vitals;
        v.health = v.health.min(m.max_shell(t));
        ev.hungry = true;
    }
}

/// Crab `c` (run here) reaches shared `thing`. In solo play or on the host
/// it takes it at once if it's there and there's room (a host tells
/// everyone). A guest's crab asks the host, and gets it only when the host
/// says it's theirs; it's gone on this screen meanwhile.
fn reach(
    c: &mut SimCrab,
    thing: Thing,
    shared: &mut Shared,
    net: &mut Option<Net>,
    t: &Tuning,
) -> bool {
    if thing.carry().is_some_and(|carry| !c.pickup.accepts(carry)) {
        return false;
    }
    if !shared.there(thing, t) {
        return false;
    }
    let small = |th: Thing| th.carry().is_some_and(Carry::small);
    match net {
        Some(n) if !n.host => {
            let waiting = n.asked.iter().filter(|a| a.0 == c.id && small(a.1)).count();
            if !shared::room(&c.mover, thing, waiting, t) {
                c.events.shell_full |= small(thing);
                return false;
            }
            n.asked.push((c.id, thing));
            shared.take(thing, t);
            n.send(To::Host, Msg::Take { by: c.id, thing });
            false
        }
        _ => {
            let (m, v) = (&mut c.mover, &mut c.fighter.vitals);
            if shared::give(m, v, &mut c.events, thing, t) {
                shared.take(thing, t);
                if let Some(n) = net {
                    let by = Some(c.id);
                    n.send(To::Everyone, Msg::Taken { by, thing });
                }
                true
            } else {
                false
            }
        }
    }
}

/// Does the device with these crabs (the host's, if `host`) run `e`?
fn runs_here(host: bool, crabs: &[SimCrab], e: &Enemy) -> bool {
    match e.runner {
        None => host,
        Some(id) => crabs.iter().any(|c| c.id == id && !c.remote),
    }
}

/// Where messages about `e` go: the device that runs it.
fn runner_of(e: &Enemy) -> To {
    e.runner.map_or(To::Host, To::Player)
}

/// Is the crab's body pressed against (or overlapping) `r`?
fn against(m: &Mover, r: Rect, t: &Tuning) -> bool {
    let reach = 4.0;
    let (half, height) = (m.half_width(t), m.height(t));
    m.pos.x + half + reach > r.min.x
        && m.pos.x - half - reach < r.max.x
        && m.pos.y + height > r.min.y
        && m.pos.y < r.max.y
}

/// Take `thing` up if there's room for it (on its back or its shell), and
/// say so; a small thing with no room on the shell says that instead.
fn take_up(m: &mut Mover, ev: &mut StepEvents, thing: Carry, t: &Tuning) -> bool {
    let took = m.take_up(thing, t);
    if took {
        ev.picked_up = ev.picked_up.or(Some(thing));
    } else {
        ev.shell_full |= thing.small();
    }
    took
}

/// How many times the poise a crusher blow breaks: more with the heavy
/// crusher (a feat).
fn crusher_shake(m: &Mover, t: &Tuning) -> f32 {
    if m.has(crate::moult::Feat::HeavyCrusher) {
        t.moult.crusher_poise
    } else {
        1.0
    }
}

/// Is `egg` touching the crab's body (with a little reach for the claws)?
fn in_reach(m: &Mover, egg: Vec2, t: &Tuning) -> bool {
    let reach = EGG_RADIUS + 6.0;
    (egg.x - m.pos.x).abs() <= m.half_width(t) + reach
        && egg.y >= m.pos.y - reach
        && egg.y <= m.pos.y + m.height(t) + reach
}

/// The workbench's glass grips (the "Glass grips" recipe, `crate::craft`): a
/// dead glass sponge's skeleton brought home becomes glass points fitted to
/// the leg tips, so the crab can grip bare, pitted rock (`Growth::Rock`).
pub fn fit_glass_grips(m: &mut Mover) {
    m.glass_grips = true;
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::level::SPAWN;

    #[test]
    fn ownership_scratch_reuses_storage_without_changing_replay() {
        let mut warm = Sim::with_one_crab(SPAWN);
        warm.populate();
        warm.tick();
        let mut cold = warm.clone();
        let pointer = warm.ownership_scratch.as_ptr();
        let capacity = warm.ownership_scratch.capacity();
        assert!(capacity > 0 && capacity <= 4096);
        for tick in 0..120 {
            if tick == 40 || tick == 80 {
                warm.go_online(tick == 40);
                cold.go_online(tick == 40);
            }
            // The old path started with a fresh vector on every tick.
            cold.ownership_scratch = Vec::new();
            warm.tick();
            cold.tick();
            assert_eq!(warm.state_hash(), cold.state_hash());
            assert_eq!(warm.take_outbox(), cold.take_outbox());
            assert_eq!(warm.ownership_scratch.as_ptr(), pointer);
            assert_eq!(warm.ownership_scratch.capacity(), capacity);
            assert!(warm.ownership_scratch.is_empty());
        }
        // Exceptional capacity is dropped, and normal ticks recover reuse.
        warm.ownership_scratch = Vec::with_capacity(8192);
        warm.tick();
        assert_eq!(warm.ownership_scratch.capacity(), 0);
        warm.tick();
        assert!(warm.ownership_scratch.capacity() > 0);
    }

    #[test]
    fn ownership_scratch_refreshes_at_each_stage() {
        let mut sim = Sim::with_one_crab(SPAWN);
        sim.populate();
        sim.add_remote_crab(PlayerId(1), SPAWN);
        sim.go_online(true);
        sim.enemies[0].runner = Some(PlayerId(1));
        sim.enemies[1].runner = None;
        let mut runs = Vec::new();
        sim.runs_each(&mut runs);
        assert!(!runs[0]);
        assert!(runs[1]);
        let capacity = runs.capacity();

        // Later stages must observe changed authority, while an earlier
        // snapshot remains unchanged until it is explicitly refreshed.
        sim.enemies[0].runner = Some(PlayerId(0));
        assert!(!runs[0]);
        sim.runs_each(&mut runs);
        assert!(runs[0]);
        assert_eq!(runs.capacity(), capacity);
        sim.go_online(false);
        sim.runs_each(&mut runs);
        assert!(!runs[1]);

        // Solo has no network update, and must not build another snapshot.
        sim.net = None;
        let previous = runs.clone();
        sim.send_updates(&mut runs);
        assert_eq!(runs, previous);
    }

    #[test]
    fn terrain_reservations_replace_bodies_without_discarding_capacity() {
        let mut cells = crate::underwater::World::new();
        let initial = [(1, 2, 3, 4), (5, 6, 7, 8), (9, 10, 11, 12)];
        cells.reserve_other_crabs(initial);
        let allocation = cells.other_crabs.as_ptr();
        let capacity = cells.other_crabs.capacity();
        cells.reserve_other_crabs([(13, 14, 15, 16)]);
        assert_eq!(cells.other_crabs, [(13, 14, 15, 16)]);
        assert_eq!(cells.other_crabs.as_ptr(), allocation);
        assert_eq!(cells.other_crabs.capacity(), capacity);
        cells.clear_game_crab();
        cells.reserve_other_crabs(std::iter::empty());
        assert!(cells.other_crabs.is_empty());
        assert_eq!(cells.other_crabs.as_ptr(), allocation);
    }

    #[test]
    fn state_hash_preserves_the_replay_format_without_pending_controls() {
        for cellular in [false, true] {
            let mut sim = Sim::with_one_crab(SPAWN);
            if cellular {
                sim.enable_underwater_cells();
                sim.owned_rng = Some([(1, Rng::new(7))].into());
            }
            sim.populate();
            for _ in 0..3 {
                let mut crabs = sim.crabs.clone();
                for crab in &mut crabs {
                    crab.controls = Controls::default();
                }
                // This is the original replay hash's exact byte layout.
                let expected = fnv1a(
                    format!(
                        "{} {:?} {:?} {:?} {:?}{}{}{}{} {:?}",
                        sim.tick,
                        crabs,
                        sim.enemies,
                        sim.rng,
                        sim.shared,
                        sim.canyon
                            .as_ref()
                            .map_or(String::new(), |v| format!(" {v:?}")),
                        sim.salvage
                            .as_ref()
                            .map_or(String::new(), |v| format!(" {v:?}")),
                        sim.owned_rng
                            .as_ref()
                            .map_or(String::new(), |v| format!(" {v:?}")),
                        sim.level
                            .cells
                            .as_ref()
                            .map_or(String::new(), |v| format!(" {v:?}")),
                        sim.watchers,
                    )
                    .as_bytes(),
                );
                sim.set_controls(
                    PlayerId(0),
                    Controls {
                        walk: 1.0,
                        jump_pressed: true,
                        ..Controls::default()
                    },
                );
                assert_eq!(sim.state_hash(), expected);
                assert_eq!(sim.state_hash_streamed(), expected);
                sim.tick();
                assert_ne!(sim.state_hash(), expected);
            }
        }
    }

    #[test]
    fn a_quick_tap_between_ticks_still_counts() {
        let mut sim = Sim::with_one_crab(SPAWN);
        let tap = Controls {
            jump_pressed: true,
            jump_held: true,
            ..Controls::default()
        };
        sim.set_controls(PlayerId(0), tap);
        // Let go before the tick runs.
        sim.set_controls(PlayerId(0), Controls::default());
        sim.tick();
        assert!(sim.crabs()[0].events.crouched, "the press was kept");
    }

    #[test]
    fn ticks_count_game_time() {
        let mut sim = Sim::with_one_crab(SPAWN);
        for _ in 0..240 {
            sim.tick();
        }
        assert_eq!(sim.tick_count(), 240);
        assert!((sim.time() - 2.0).abs() < 1e-6);
    }

    #[test]
    fn report_recording_skips_world_hash_but_preserves_inputs_and_events() {
        let mut sim = Sim::with_one_crab(SPAWN);
        sim.enable_underwater_cells();
        sim.start_recording();
        sim.spawn_enemy(crate::enemy::Kind::Mantis, Vec2::new(420.0, 0.0));
        sim.set_controls(
            PlayerId(0),
            Controls {
                walk: 0.5,
                dig_held: true,
                down: true,
                ..Controls::default()
            },
        );
        sim.tick();
        sim.set_controls(PlayerId(0), Controls::default());
        sim.tick();
        STATE_HASH_CALLS.with(|calls| calls.set(0));

        let report = sim.recording_for_report().unwrap();
        assert_eq!(STATE_HASH_CALLS.with(|calls| calls.get()), 0);
        assert!(report.hash.is_none());
        assert!(!report.inputs.is_empty());
        assert!(!report.spawns.is_empty());

        let mut full = sim.recording().unwrap();
        assert_eq!(STATE_HASH_CALLS.with(|calls| calls.get()), 1);
        assert!(full.hash.is_some(), "F9 keeps the end-state hash");
        full.hash = None;
        assert_eq!(report, full);
    }

    #[test]
    fn normal_report_recording_keeps_final_hash() {
        let mut sim = Sim::with_one_crab(SPAWN);
        sim.start_recording();
        sim.tick();
        assert_eq!(
            sim.recording_for_report().unwrap(),
            sim.recording().unwrap()
        );
        assert!(sim.recording_for_report().unwrap().hash.is_some());
    }

    #[test]
    fn replay_start_comparison_checks_world_crab_and_memory_but_not_controls() {
        let mut original = Sim::with_one_crab(SPAWN);
        original.enable_underwater_cells();
        let mut other = original.clone();
        assert!(original.matches_recording_start(&other, true));
        other.crabs[0].controls.walk = 1.0;
        assert!(original.matches_recording_start(&other, true));
        other.crabs[0].mover.pos.x += 1.0;
        assert!(!original.matches_recording_start(&other, true));
        other = original.clone();
        other.crabs[0].memory.now += 1;
        assert!(!original.matches_recording_start(&other, true));
        other = original.clone();
        other.level.cells.as_mut().unwrap().step(0.35);
        assert!(!original.matches_recording_start(&other, true));
    }
}
