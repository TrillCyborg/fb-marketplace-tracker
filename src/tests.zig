const std = @import("std");
const native_sdk = @import("native_sdk");
const main = @import("main.zig");

const canvas = native_sdk.canvas;
const testing = std.testing;
const AppMarkup = canvas.MarkupView(main.Model, main.Msg);

const good_snapshot =
    \\{
    \\  "version": 1,
    \\  "status": "ok",
    \\  "fetchedAt": "2026-07-10T18:30:00.000Z",
    \\  "totalUnreadThreads": 3,
    \\  "listings": [
    \\    {"id":"100","title":"Walnut desk","price":"$120","status":"active","url":"https://www.facebook.com/marketplace/item/100/","unreadThreads":3},
    \\    {"id":"200","title":"Floor lamp","price":"$25","status":"active","url":"https://www.facebook.com/marketplace/item/200/","unreadThreads":0}
    \\  ],
    \\  "warnings": [],
    \\  "error": null
    \\}
;

const unknown_snapshot =
    \\{
    \\  "version":1,
    \\  "status":"ok",
    \\  "fetchedAt":"2026-07-10T18:31:00.000Z",
    \\  "totalUnreadThreads":null,
    \\  "listings":[{"id":"300","title":"Bike","price":"$50","status":"active","url":"https://www.facebook.com/marketplace/item/300/","unreadThreads":null}],
    \\  "warnings":["inbox_unread_state_unknown"],
    \\  "error":null
    \\}
;

const auth_snapshot =
    \\{"version":1,"status":"auth_required","fetchedAt":"2026-07-10T18:32:00.000Z","totalUnreadThreads":0,"listings":[],"warnings":[],"error":"facebook_authentication_required"}
;

fn buildTree(arena: std.mem.Allocator, model: *const main.Model) !main.AppUi.Tree {
    var view = try AppMarkup.init(arena, main.app_markup);
    var ui = main.AppUi.init(arena);
    const node = view.build(&ui, model) catch |err| {
        if (err == error.MarkupBuild) {
            std.debug.print("app.native:{d}:{d}: {s}\n", .{ view.diagnostic.line, view.diagnostic.column, view.diagnostic.message });
        }
        return err;
    };
    return ui.finalize(node);
}

fn findByText(widget: canvas.Widget, kind: canvas.WidgetKind, value: []const u8) ?canvas.Widget {
    if (widget.kind == kind and std.mem.eql(u8, widget.text, value)) return widget;
    for (widget.children) |child| {
        if (findByText(child, kind, value)) |found| return found;
    }
    return null;
}

fn setTestPaths(model: *main.Model) void {
    const node = "/tmp/assets/runtime/node";
    @memcpy(model.node_path_buffer[0..node.len], node);
    model.node_path_len = node.len;
    const helper = "/tmp/assets/helper/bin/cli.js";
    @memcpy(model.helper_path_buffer[0..helper.len], helper);
    model.helper_path_len = helper.len;
}

test "snapshot JSON decodes active listings, totals, zero badges, and metadata" {
    var model = main.initialModel();
    try main.decodeSnapshot(&model, good_snapshot);

    try testing.expectEqual(main.SnapshotStatus.ok, model.status);
    try testing.expectEqual(@as(?u32, 3), model.total_unread);
    try testing.expectEqual(@as(usize, 2), model.listings().len);
    try testing.expectEqualStrings("Walnut desk", model.listings()[0].title);
    try testing.expectEqualStrings("3", model.listings()[0].badge_text);
    try testing.expectEqualStrings("primary", model.listings()[0].badge_variant);
    try testing.expectEqualStrings("0", model.listings()[1].badge_text);
    try testing.expectEqualStrings("secondary", model.listings()[1].badge_variant);
    try testing.expectEqualStrings("2026-07-10T18:30:00.000Z", model.fetchedAt());
}

test "unknown unread values remain unknown and never become zero" {
    var model = main.initialModel();
    try main.decodeSnapshot(&model, unknown_snapshot);

    try testing.expectEqual(@as(?u32, null), model.total_unread);
    try testing.expectEqual(@as(?u32, null), model.listings()[0].unread_threads);
    try testing.expectEqualStrings("—", model.listings()[0].badge_text);

    var scratch: main.MarketplaceApp.StatusItemScratch = .{};
    const state = main.statusItem(&model, &scratch);
    try testing.expectEqualStrings("🛒 —", state.title);
}

test "malformed and error snapshots preserve the last good listing bank" {
    var model = main.initialModel();
    try main.decodeSnapshot(&model, good_snapshot);
    const original_bank = model.active_bank;

    try testing.expectError(error.InvalidJson, main.decodeSnapshot(&model, "{broken"));
    try testing.expectEqual(original_bank, model.active_bank);
    try testing.expectEqualStrings("Walnut desk", model.listings()[0].title);

    try main.decodeSnapshot(&model,
        \\{"version":1,"status":"error","fetchedAt":"2026-07-10T18:40:00.000Z","totalUnreadThreads":0,"listings":[],"warnings":["poll_failed"],"error":"network_unreachable"}
    );
    try testing.expectEqual(main.SnapshotStatus.error_state, model.status);
    try testing.expectEqual(original_bank, model.active_bank);
    try testing.expectEqualStrings("Walnut desk", model.listings()[0].title);
    try testing.expectEqualStrings("network_unreachable", model.errorMessage());
}

test "snapshot totals must agree with per-listing unread counts" {
    var model = main.initialModel();
    try testing.expectError(error.UnreadTotalMismatch, main.decodeSnapshot(&model,
        \\{"version":1,"status":"ok","fetchedAt":"now","totalUnreadThreads":7,"listings":[{"id":"1","title":"Chair","price":"$10","status":"active","url":"https://example.com/1","unreadThreads":2}],"warnings":[],"error":null}
    ));
    try testing.expect(!model.has_last_good);
}

test "refresh locking prevents overlapping poll spawns" {
    var model = main.initialModel();
    setTestPaths(&model);
    var fx = main.Effects.init(testing.allocator);
    defer fx.deinit();
    fx.executor = .fake;

    main.update(&model, .refresh_now, &fx);
    try testing.expect(model.refreshing);
    try testing.expectEqual(@as(usize, 1), fx.pendingSpawnCount());
    const request = fx.pendingSpawnAt(0).?;
    try testing.expectEqualStrings("/tmp/assets/runtime/node", request.argv[0]);
    try testing.expectEqualStrings("/tmp/assets/helper/bin/cli.js", request.argv[1]);
    try testing.expectEqualStrings("poll", request.argv[2]);

    main.update(&model, .refresh_now, &fx);
    try testing.expectEqual(@as(usize, 1), fx.pendingSpawnCount());
}

test "poll completion selects one-shot success and failure timing" {
    var model = main.initialModel();
    var fx = main.Effects.init(testing.allocator);
    defer fx.deinit();
    fx.executor = .fake;

    main.update(&model, .{ .poll_done = .{ .key = main.poll_effect_key, .code = 0, .reason = .exited, .output = good_snapshot } }, &fx);
    try testing.expectEqual(main.success_refresh_ms, main.refreshDelay(&model));
    try testing.expectEqual(@as(usize, 1), fx.pendingTimerCount());
    try testing.expectEqual(main.success_refresh_ms, fx.pendingTimerAt(0).?.interval_ms);
    try testing.expectEqual(native_sdk.TimerMode.one_shot, fx.pendingTimerAt(0).?.mode);

    main.update(&model, .{ .poll_done = .{ .key = main.poll_effect_key, .code = 1, .reason = .exited, .stderr_tail = "network failed" } }, &fx);
    try testing.expectEqual(main.SnapshotStatus.stale, model.status);
    try testing.expectEqual(main.failure_refresh_ms, main.refreshDelay(&model));
    try testing.expectEqual(main.failure_refresh_ms, fx.pendingTimerAt(0).?.interval_ms);
    try testing.expectEqualStrings("Walnut desk", model.listings()[0].title);
}

test "tray command routing and conditional sign-in menu are deterministic" {
    try testing.expect(main.onCommand("tracker.show").? == .show_window);
    try testing.expect(main.onCommand("tracker.refresh").? == .refresh_now);
    try testing.expect(main.onCommand("tracker.sign-in").? == .sign_in);
    try testing.expect(main.onCommand("tracker.quit").? == .quit);
    try testing.expect(main.onCommand("tracker.unknown") == null);

    var model = main.initialModel();
    try main.decodeSnapshot(&model, good_snapshot);
    var scratch: main.MarketplaceApp.StatusItemScratch = .{};
    var state = main.statusItem(&model, &scratch);
    try testing.expectEqualStrings("🛒 3", state.title);
    try testing.expectEqual(@as(usize, 4), state.items.len);

    try main.decodeSnapshot(&model, auth_snapshot);
    try testing.expectEqual(main.SnapshotStatus.auth_required, model.status);
    try testing.expectEqual(@as(?u32, null), model.total_unread);
    try testing.expectEqual(@as(usize, 0), model.listings().len);
    state = main.statusItem(&model, &scratch);
    try testing.expectEqual(@as(usize, 5), state.items.len);
    try testing.expectEqualStrings("Sign In", state.items[2].label);
    try testing.expectEqualStrings("tracker.sign-in", state.items[2].command);
}

test "markup renders populated and auth-required states and lays out" {
    var arena_state = std.heap.ArenaAllocator.init(testing.allocator);
    defer arena_state.deinit();

    var model = main.initialModel();
    try main.decodeSnapshot(&model, good_snapshot);
    var tree = try buildTree(arena_state.allocator(), &model);
    try testing.expect(findByText(tree.root, .text, "Walnut desk") != null);
    try testing.expect(findByText(tree.root, .badge, "3") != null);
    try testing.expect(findByText(tree.root, .badge, "0") != null);

    var nodes: [256]canvas.WidgetLayoutNode = undefined;
    const layout = try canvas.layoutWidgetTree(tree.root, native_sdk.geometry.RectF.init(0, 0, 420, 520), &nodes);
    try testing.expect(layout.nodes.len > 0);

    try main.decodeSnapshot(&model, auth_snapshot);
    tree = try buildTree(arena_state.allocator(), &model);
    try testing.expect(findByText(tree.root, .text, "Facebook sign-in required") != null);
    try testing.expect(findByText(tree.root, .button, "Sign In") != null);
}
