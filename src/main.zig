const std = @import("std");
const runner = @import("runner");
const native_sdk = @import("native_sdk");

pub const panic = std.debug.FullPanic(native_sdk.debug.capturePanic);

const canvas = native_sdk.canvas;
const geometry = native_sdk.geometry;

const app_name = "fb-marketplace-tracker";
const display_name = "FB Marketplace Tracker";
const bundle_id = "dev.native_sdk.fb_marketplace_tracker";
const canvas_label = "main-canvas";
const window_width: f32 = 420;
const window_height: f32 = 520;

pub const success_refresh_ms: u64 = 60_000;
pub const failure_refresh_ms: u64 = 5 * 60_000;
pub const poll_effect_key: u64 = 1;
pub const sign_in_effect_key: u64 = 2;
pub const refresh_timer_key: u64 = 1;

const max_listings = 32;
const snapshot_storage_bytes = 64 * 1024;
const max_resource_path_bytes = 2048;
const max_error_bytes = 512;
const inbox_url = "https://www.facebook.com/marketplace/inbox/";
const node_asset_path = "assets/runtime/node";
const helper_asset_path = "assets/helper/bin/cli.js";

extern fn fb_tracker_prepare() void;
extern fn fb_tracker_show() void;
extern fn fb_tracker_hide() void;
extern fn fb_tracker_quit() void;
extern fn fb_tracker_open_url(bytes: [*]const u8, len: usize) void;
extern fn fb_tracker_resource_path(relative: [*]const u8, relative_len: usize, output: [*]u8, output_len: usize) usize;

const app_permissions = [_][]const u8{ native_sdk.security.permission_command, native_sdk.security.permission_view };
const shell_views = [_]native_sdk.ShellView{
    .{
        .label = canvas_label,
        .kind = .gpu_surface,
        .fill = true,
        .role = "Marketplace listings",
        .accessibility_label = "Facebook Marketplace listings",
        .gpu_backend = .metal,
        .gpu_pixel_format = .bgra8_unorm,
        .gpu_present_mode = .timer,
        .gpu_alpha_mode = .@"opaque",
        .gpu_color_space = .srgb,
        .gpu_vsync = true,
    },
};
const shell_windows = [_]native_sdk.ShellWindow{.{
    .label = "main",
    .title = display_name,
    .width = window_width,
    .height = window_height,
    .resizable = false,
    .restore_state = false,
    .restore_policy = .center_on_primary,
    .titlebar = .chromeless,
    .views = &shell_views,
}};
const shell_scene: native_sdk.ShellConfig = .{ .windows = &shell_windows };

pub const SnapshotStatus = enum {
    loading,
    ok,
    stale,
    auth_required,
    error_state,
};

pub const Listing = struct {
    id: []const u8 = "",
    title: []const u8 = "",
    price: []const u8 = "",
    url: []const u8 = "",
    unread_threads: ?u32 = null,
    badge_text: []const u8 = "—",
    badge_variant: []const u8 = "secondary",
    accessibility_label: []const u8 = "Marketplace listing",
    badge_accessibility_label: []const u8 = "Unread count unknown",
};

pub const Model = struct {
    pub const view_unbound = .{
        "status",
        "refreshing",
        "signing_in",
        "has_last_good",
        "active_bank",
        "listing_counts",
        "listing_banks",
        "string_banks",
        "fetched_at",
        "total_unread",
        "error_buffer",
        "error_len",
        "node_path_buffer",
        "node_path_len",
        "helper_path_buffer",
        "helper_path_len",
        "nodePath",
        "helperPath",
    };

    status: SnapshotStatus = .loading,
    refreshing: bool = false,
    signing_in: bool = false,
    has_last_good: bool = false,
    active_bank: usize = 0,
    listing_counts: [2]usize = .{ 0, 0 },
    listing_banks: [2][max_listings]Listing = .{ [_]Listing{.{}} ** max_listings, [_]Listing{.{}} ** max_listings },
    string_banks: [2][snapshot_storage_bytes]u8 = undefined,
    fetched_at: [2][]const u8 = .{ "", "" },
    total_unread: ?u32 = null,
    error_buffer: [max_error_bytes]u8 = undefined,
    error_len: usize = 0,
    node_path_buffer: [max_resource_path_bytes]u8 = undefined,
    node_path_len: usize = 0,
    helper_path_buffer: [max_resource_path_bytes]u8 = undefined,
    helper_path_len: usize = 0,

    pub fn listings(self: *const Model) []const Listing {
        return self.listing_banks[self.active_bank][0..self.listing_counts[self.active_bank]];
    }

    pub fn hasListings(self: *const Model) bool {
        return self.listing_counts[self.active_bank] > 0;
    }

    pub fn isLoading(self: *const Model) bool {
        return self.status == .loading;
    }

    pub fn isAuthRequired(self: *const Model) bool {
        return self.status == .auth_required;
    }

    pub fn isStale(self: *const Model) bool {
        return self.status == .stale;
    }

    pub fn hasError(self: *const Model) bool {
        return self.status == .error_state;
    }

    pub fn isEmpty(self: *const Model) bool {
        return self.status == .ok and !self.hasListings();
    }

    pub fn fetchedAt(self: *const Model) []const u8 {
        return self.fetched_at[self.active_bank];
    }

    pub fn errorMessage(self: *const Model) []const u8 {
        return self.error_buffer[0..self.error_len];
    }

    pub fn nodePath(self: *const Model) []const u8 {
        return self.node_path_buffer[0..self.node_path_len];
    }

    pub fn helperPath(self: *const Model) []const u8 {
        return self.helper_path_buffer[0..self.helper_path_len];
    }

    fn setError(self: *Model, message: []const u8) void {
        self.error_len = @min(message.len, self.error_buffer.len);
        @memcpy(self.error_buffer[0..self.error_len], message[0..self.error_len]);
    }

    fn clearError(self: *Model) void {
        self.error_len = 0;
    }
};

pub const Msg = union(enum) {
    show_window,
    hide_window,
    refresh_now,
    sign_in,
    open_inbox,
    quit,
    refresh_tick: native_sdk.EffectTimer,
    poll_done: native_sdk.EffectExit,
    sign_in_done: native_sdk.EffectExit,

    pub const view_unbound = .{ "show_window", "quit", "refresh_tick", "poll_done", "sign_in_done" };
};

pub const MarketplaceApp = native_sdk.UiApp(Model, Msg);
pub const Effects = MarketplaceApp.Effects;
pub const AppUi = canvas.Ui(Msg);
pub const app_markup = @embedFile("app.native");

pub fn initialModel() Model {
    return .{};
}

fn resolveResourcePath(relative: []const u8, output: []u8) []const u8 {
    const written = fb_tracker_resource_path(relative.ptr, relative.len, output.ptr, output.len);
    if (written > 0 and written <= output.len) return output[0..written];
    const count = @min(relative.len, output.len);
    @memcpy(output[0..count], relative[0..count]);
    return output[0..count];
}

fn initializeRuntimePaths(model: *Model) void {
    const node = resolveResourcePath(node_asset_path, &model.node_path_buffer);
    model.node_path_len = node.len;
    const helper = resolveResourcePath(helper_asset_path, &model.helper_path_buffer);
    model.helper_path_len = helper.len;
}

pub fn initFx(model: *Model, fx: *Effects) void {
    fb_tracker_prepare();
    initializeRuntimePaths(model);
    beginPoll(model, fx);
}

pub fn update(model: *Model, msg: Msg, fx: *Effects) void {
    switch (msg) {
        .show_window => fb_tracker_show(),
        .hide_window => fb_tracker_hide(),
        .open_inbox => fb_tracker_open_url(inbox_url.ptr, inbox_url.len),
        .quit => {
            fx.cancelTimer(refresh_timer_key);
            if (model.refreshing) fx.cancel(poll_effect_key);
            if (model.signing_in) fx.cancel(sign_in_effect_key);
            fb_tracker_quit();
        },
        .refresh_now => {
            if (model.refreshing or model.signing_in) return;
            fx.cancelTimer(refresh_timer_key);
            beginPoll(model, fx);
        },
        .sign_in => {
            if (model.signing_in or model.refreshing) return;
            fx.cancelTimer(refresh_timer_key);
            model.signing_in = true;
            model.clearError();
            fx.spawn(.{
                .key = sign_in_effect_key,
                .argv = &.{ model.nodePath(), model.helperPath(), "sign-in" },
                .output = .collect,
                .on_exit = Effects.exitMsg(.sign_in_done),
            });
        },
        .refresh_tick => |timer| switch (timer.outcome) {
            .fired => if (!model.refreshing and !model.signing_in) beginPoll(model, fx),
            .rejected => markPollFailure(model, "refresh_timer_rejected"),
        },
        .poll_done => |exit| finishPoll(model, exit, fx),
        .sign_in_done => |exit| {
            model.signing_in = false;
            if (exit.reason == .exited and exit.code == 0) {
                beginPoll(model, fx);
            } else {
                markPollFailure(model, if (exit.stderr_tail.len > 0) exit.stderr_tail else "facebook_sign_in_failed");
                scheduleNextRefresh(model, fx);
            }
        },
    }
}

fn beginPoll(model: *Model, fx: *Effects) void {
    if (model.refreshing or model.signing_in) return;
    model.refreshing = true;
    if (!model.has_last_good) model.status = .loading;
    model.clearError();
    fx.spawn(.{
        .key = poll_effect_key,
        .argv = &.{ model.nodePath(), model.helperPath(), "poll" },
        .output = .collect,
        .on_exit = Effects.exitMsg(.poll_done),
    });
}

fn finishPoll(model: *Model, exit: native_sdk.EffectExit, fx: *Effects) void {
    model.refreshing = false;
    if (exit.reason != .exited or exit.code != 0 or exit.output_truncated) {
        markPollFailure(model, if (exit.stderr_tail.len > 0) exit.stderr_tail else "marketplace_poll_failed");
        scheduleNextRefresh(model, fx);
        return;
    }

    decodeSnapshot(model, exit.output) catch |err| {
        markPollFailure(model, @errorName(err));
        scheduleNextRefresh(model, fx);
        return;
    };
    scheduleNextRefresh(model, fx);
}

fn markPollFailure(model: *Model, message: []const u8) void {
    model.status = if (model.has_last_good) .stale else .error_state;
    model.setError(message);
}

pub fn refreshDelay(model: *const Model) u64 {
    return if (model.status == .ok) success_refresh_ms else failure_refresh_ms;
}

fn scheduleNextRefresh(model: *const Model, fx: *Effects) void {
    fx.startTimer(.{
        .key = refresh_timer_key,
        .interval_ms = refreshDelay(model),
        .mode = .one_shot,
        .on_fire = Effects.timerMsg(.refresh_tick),
    });
}

pub fn onCommand(name: []const u8) ?Msg {
    if (std.mem.eql(u8, name, "tracker.show")) return .show_window;
    if (std.mem.eql(u8, name, "tracker.refresh")) return .refresh_now;
    if (std.mem.eql(u8, name, "tracker.sign-in")) return .sign_in;
    if (std.mem.eql(u8, name, "tracker.quit")) return .quit;
    return null;
}

pub fn statusItem(model: *const Model, scratch: *MarketplaceApp.StatusItemScratch) MarketplaceApp.StatusItemState {
    const title = if (model.total_unread) |total|
        std.fmt.bufPrint(&scratch.title_buffer, "🛒 {d}", .{total}) catch "🛒"
    else
        std.fmt.bufPrint(&scratch.title_buffer, "🛒 —", .{}) catch "🛒";

    var count: usize = 0;
    scratch.items[count] = .{ .id = 1, .label = "Show Listings", .command = "tracker.show" };
    count += 1;
    scratch.items[count] = .{ .id = 2, .label = if (model.refreshing) "Refreshing…" else "Refresh Now", .command = "tracker.refresh", .enabled = !model.refreshing and !model.signing_in };
    count += 1;
    if (model.status == .auth_required) {
        scratch.items[count] = .{ .id = 3, .label = if (model.signing_in) "Signing In…" else "Sign In", .command = "tracker.sign-in", .enabled = !model.signing_in and !model.refreshing };
        count += 1;
    }
    scratch.items[count] = .{ .separator = true };
    count += 1;
    scratch.items[count] = .{ .id = 4, .label = "Quit", .command = "tracker.quit" };
    count += 1;
    return .{ .title = title, .items = scratch.items[0..count] };
}

const SnapshotStore = struct {
    buffer: []u8,
    index: usize = 0,

    fn copy(self: *SnapshotStore, value: []const u8) ![]const u8 {
        if (self.index + value.len > self.buffer.len) return error.SnapshotTooLarge;
        const output = self.buffer[self.index .. self.index + value.len];
        @memcpy(output, value);
        self.index += value.len;
        return output;
    }

    fn format(self: *SnapshotStore, comptime fmt: []const u8, args: anytype) ![]const u8 {
        const output = std.fmt.bufPrint(self.buffer[self.index..], fmt, args) catch return error.SnapshotTooLarge;
        self.index += output.len;
        return output;
    }
};

fn parseStatus(value: []const u8) !SnapshotStatus {
    if (std.mem.eql(u8, value, "ok")) return .ok;
    if (std.mem.eql(u8, value, "stale")) return .stale;
    if (std.mem.eql(u8, value, "auth_required")) return .auth_required;
    if (std.mem.eql(u8, value, "error")) return .error_state;
    return error.InvalidSnapshotStatus;
}

const WireListing = struct {
    id: []const u8,
    title: []const u8,
    price: []const u8,
    status: []const u8,
    url: []const u8,
    unreadThreads: ?u32,
};

const WireSnapshot = struct {
    version: u32,
    status: []const u8,
    fetchedAt: []const u8,
    totalUnreadThreads: ?u32,
    listings: []const WireListing,
    @"error": ?[]const u8,
};

pub fn decodeSnapshot(model: *Model, payload: []const u8) !void {
    const parsed = std.json.parseFromSlice(WireSnapshot, std.heap.page_allocator, payload, .{ .ignore_unknown_fields = true }) catch return error.InvalidJson;
    defer parsed.deinit();
    const snapshot = parsed.value;
    if (snapshot.version != 1) return error.UnsupportedSnapshotVersion;
    const next_status = try parseStatus(snapshot.status);
    const expected_total = snapshot.totalUnreadThreads;
    const inactive = model.active_bank ^ 1;
    var store = SnapshotStore{ .buffer = &model.string_banks[inactive] };
    const fetched_at = try store.copy(snapshot.fetchedAt);
    var count: usize = 0;
    var computed_total: u32 = 0;
    var total_known = true;

    for (snapshot.listings) |wire| {
        if (count >= max_listings) return error.TooManyListings;
        var listing: Listing = .{};
        listing.id = try store.copy(wire.id);
        listing.title = try store.copy(wire.title);
        listing.price = try store.copy(wire.price);
        listing.url = try store.copy(wire.url);
        if (!std.mem.eql(u8, wire.status, "active")) return error.InvalidListingStatus;
        listing.unread_threads = wire.unreadThreads;
        if (listing.unread_threads) |unread| {
            if (std.math.maxInt(u32) - computed_total < unread) return error.UnreadTotalOverflow;
            computed_total += unread;
            listing.badge_text = try store.format("{d}", .{unread});
            listing.badge_variant = if (unread > 0) "primary" else "secondary";
        } else {
            total_known = false;
            listing.badge_text = "—";
            listing.badge_variant = "secondary";
        }
        listing.accessibility_label = try store.format("{s}, {s}, {s}", .{ listing.title, listing.price, if (listing.unread_threads == null) "unread count unknown" else "unread count available" });
        listing.badge_accessibility_label = try store.format("Unread buyer conversations for {s}: {s}", .{ listing.title, listing.badge_text });
        model.listing_banks[inactive][count] = listing;
        count += 1;
    }

    const actual_total: ?u32 = if (total_known) computed_total else null;
    if (expected_total != actual_total) return error.UnreadTotalMismatch;

    model.clearError();
    model.status = next_status;
    switch (next_status) {
        .ok => {
            model.listing_counts[inactive] = count;
            model.fetched_at[inactive] = fetched_at;
            model.active_bank = inactive;
            model.total_unread = actual_total;
            model.has_last_good = true;
        },
        .stale => {
            if (count > 0 or !model.has_last_good) {
                model.listing_counts[inactive] = count;
                model.fetched_at[inactive] = fetched_at;
                model.active_bank = inactive;
                model.total_unread = actual_total;
                model.has_last_good = count > 0;
            }
            copySnapshotError(model, snapshot.@"error", "Marketplace data is stale");
        },
        .auth_required => {
            // Authentication failure is a signed-out state, not stale data:
            // do not leave the previous account's badges visible beneath the
            // sign-in prompt or in the menu-bar total.
            model.listing_counts[model.active_bank] = 0;
            model.total_unread = null;
            copySnapshotError(model, snapshot.@"error", "Facebook sign-in is required");
        },
        .error_state => copySnapshotError(model, snapshot.@"error", "Marketplace refresh failed"),
        .loading => unreachable,
    }
}

fn copySnapshotError(model: *Model, value: ?[]const u8, fallback: []const u8) void {
    model.setError(value orelse fallback);
}

pub fn main(init: std.process.Init) !void {
    const app_state = try MarketplaceApp.create(std.heap.page_allocator, .{
        .name = app_name,
        .scene = shell_scene,
        .canvas_label = canvas_label,
        .update_fx = update,
        .init_fx = initFx,
        .on_command = onCommand,
        .status_item = .{ .tooltip = display_name },
        .status_item_fn = statusItem,
        .markup = .{ .source = app_markup, .watch_path = "src/app.native", .io = init.io },
    });
    defer app_state.destroy();
    app_state.model = initialModel();

    try runner.runWithOptions(app_state.app(), .{
        .app_name = app_name,
        .window_title = display_name,
        .bundle_id = bundle_id,
        .icon_path = "assets/icon.svg",
        .default_frame = geometry.RectF.init(0, 0, window_width, window_height),
        .restore_state = false,
        .js_window_api = false,
        .security = .{
            .permissions = &app_permissions,
            .navigation = .{ .allowed_origins = &.{ "zero://inline", "zero://app" } },
        },
    }, init);
}

test {
    _ = @import("tests.zig");
}
