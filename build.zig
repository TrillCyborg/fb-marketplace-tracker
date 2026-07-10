const std = @import("std");
const native_sdk = @import("native_sdk");

pub fn build(b: *std.Build) void {
    const dependency = b.dependency("native_sdk", .{});
    const artifacts = native_sdk.addAppArtifacts(b, dependency, .{ .name = "fb-marketplace-tracker" });
    const objc_flags: []const []const u8 = if (b.sysroot) |sysroot| &.{
        "-fobjc-arc",
        "-fno-sanitize=builtin",
        "-mmacosx-version-min=11.0",
        "-isysroot",
        sysroot,
        b.fmt("-I{s}/usr/include", .{sysroot}),
    } else &.{ "-fobjc-arc", "-fno-sanitize=builtin", "-mmacosx-version-min=11.0" };

    const module = artifacts.exe.root_module;
    {
        module.addCSourceFile(.{
            .file = b.path("src/macos_shim.m"),
            .flags = objc_flags,
        });
        module.linkFramework("AppKit", .{});
        module.linkFramework("Foundation", .{});
        if (b.sysroot) |sysroot| {
            module.addFrameworkPath(.{ .cwd_relative = b.pathJoin(&.{ sysroot, "System/Library/Frameworks" }) });
        }
    }
    if (artifacts.tests.root_module != artifacts.exe.root_module) {
        const test_module = artifacts.tests.root_module;
        test_module.addCSourceFile(.{ .file = b.path("src/macos_shim.m"), .flags = objc_flags });
        test_module.linkFramework("AppKit", .{});
        test_module.linkFramework("Foundation", .{});
        if (b.sysroot) |sysroot| {
            test_module.addFrameworkPath(.{ .cwd_relative = b.pathJoin(&.{ sysroot, "System/Library/Frameworks" }) });
        }
    }
}
