#import <AppKit/AppKit.h>
#import <Foundation/Foundation.h>

static __weak NSWindow *FBTrackerWindow = nil;

static void FBTrackerOnMain(BOOL wait, dispatch_block_t block) {
    if ([NSThread isMainThread]) {
        block();
    } else if (wait) {
        dispatch_sync(dispatch_get_main_queue(), block);
    } else {
        dispatch_async(dispatch_get_main_queue(), block);
    }
}

static NSWindow *FBTrackerResolveWindow(void) {
    NSWindow *window = FBTrackerWindow ?: NSApp.mainWindow ?: NSApp.keyWindow;
    if (!window) {
        for (NSWindow *candidate in NSApp.windows) {
            if (candidate.contentView != nil) {
                window = candidate;
                break;
            }
        }
    }
    if (window) FBTrackerWindow = window;
    return window;
}

void fb_tracker_prepare(void) {
    FBTrackerOnMain(YES, ^{
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
        NSWindow *window = FBTrackerResolveWindow();
        if (!window) return;

        window.alphaValue = 0.0;
        window.opaque = NO;
        window.backgroundColor = NSColor.clearColor;
        window.hasShadow = YES;
        window.level = NSFloatingWindowLevel;
        window.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces |
            NSWindowCollectionBehaviorFullScreenAuxiliary;
        window.movableByWindowBackground = YES;
        window.contentView.wantsLayer = YES;
        window.contentView.layer.cornerRadius = 14.0;
        window.contentView.layer.masksToBounds = YES;

        // Native SDK canvas windows are shown after their first present.
        // Keep that deferred show invisible, then order the window out once
        // the run loop begins so launch is genuinely menu-bar-only.
        dispatch_async(dispatch_get_main_queue(), ^{
            [window orderOut:nil];
            window.alphaValue = 1.0;
        });
    });
}

void fb_tracker_show(void) {
    FBTrackerOnMain(NO, ^{
        NSWindow *window = FBTrackerResolveWindow();
        if (!window) return;
        NSScreen *screen = window.screen ?: NSScreen.mainScreen;
        if (screen) {
            NSRect visible = screen.visibleFrame;
            NSPoint topLeft = NSMakePoint(NSMaxX(visible) - window.frame.size.width - 12.0,
                                          NSMaxY(visible) - 8.0);
            [window setFrameTopLeftPoint:topLeft];
        }
        window.alphaValue = 1.0;
        [NSApp activateIgnoringOtherApps:YES];
        [window makeKeyAndOrderFront:nil];
    });
}

void fb_tracker_hide(void) {
    FBTrackerOnMain(NO, ^{
        [FBTrackerResolveWindow() orderOut:nil];
    });
}

void fb_tracker_quit(void) {
    FBTrackerOnMain(NO, ^{
        [NSApp terminate:nil];
    });
}

void fb_tracker_open_url(const char *bytes, size_t len) {
    if (!bytes || len == 0) return;
    NSData *data = [NSData dataWithBytes:bytes length:len];
    NSString *value = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    if (value.length == 0) return;
    FBTrackerOnMain(NO, ^{
        NSURL *url = [NSURL URLWithString:value];
        if (url) [[NSWorkspace sharedWorkspace] openURL:url];
    });
}

size_t fb_tracker_resource_path(const char *relative, size_t relative_len, char *output, size_t output_len) {
    if (!relative || relative_len == 0 || !output || output_len == 0) return 0;
    @autoreleasepool {
        NSString *value = [[NSString alloc] initWithBytes:relative length:relative_len encoding:NSUTF8StringEncoding];
        if (value.length == 0) return 0;
        NSBundle *bundle = NSBundle.mainBundle;
        NSString *root = [bundle.bundlePath.pathExtension.lowercaseString isEqualToString:@"app"]
            ? bundle.resourcePath
            : NSFileManager.defaultManager.currentDirectoryPath;
        NSString *path = [[root stringByAppendingPathComponent:value] stringByStandardizingPath];
        NSData *encoded = [path dataUsingEncoding:NSUTF8StringEncoding];
        if (encoded.length == 0 || encoded.length > output_len) return 0;
        memcpy(output, encoded.bytes, encoded.length);
        return encoded.length;
    }
}
