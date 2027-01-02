package com.angellive.app;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.view.WindowManager;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AngelNativeDevice")
public class AngelNativeDevicePlugin extends Plugin {
    private static final String CHANNEL_DEFAULT_ID = "angel_live_alerts";
    private static final String CHANNEL_CHAT_ID = "angel_live_chat";
    private static final int REQ_POST_NOTIFICATIONS = 4201;

    @Override
    public void load() {
        super.load();
        ensureNotificationChannels();
    }

    private void ensureNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        Context ctx = getContext();
        if (ctx == null) return;
        NotificationManager manager = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        NotificationChannel alertsChannel = new NotificationChannel(
                CHANNEL_DEFAULT_ID,
                "Angel Live Notifications",
                NotificationManager.IMPORTANCE_HIGH
        );
        alertsChannel.setDescription("Live rooms, gifts, followers, moderation, and system updates");
        alertsChannel.enableVibration(true);
        alertsChannel.enableLights(true);
        manager.createNotificationChannel(alertsChannel);

        NotificationChannel chatChannel = new NotificationChannel(
                CHANNEL_CHAT_ID,
                "Angel Chat Messages",
                NotificationManager.IMPORTANCE_HIGH
        );
        chatChannel.setDescription("Direct and group chat messages");
        chatChannel.enableVibration(true);
        chatChannel.enableLights(true);
        manager.createNotificationChannel(chatChannel);
    }

    @PluginMethod
    public void setKeepAwake(PluginCall call) {
        final boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            JSObject ret = new JSObject();
            ret.put("active", false);
            call.resolve(ret);
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                if (enabled) {
                    activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
                JSObject ret = new JSObject();
                ret.put("active", enabled);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Failed to update screen wake lock.");
            }
        });
    }

    @PluginMethod
    public void checkNotificationPermission(PluginCall call) {
        Context ctx = getContext();
        boolean granted = true;
        if (ctx != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            granted = ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
        }
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        Activity activity = getActivity();
        Context ctx = getContext();
        if (activity == null || ctx == null) {
            JSObject ret = new JSObject();
            ret.put("granted", false);
            call.resolve(ret);
            return;
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }

        boolean alreadyGranted = ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
        if (alreadyGranted) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                ActivityCompat.requestPermissions(
                        activity,
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        REQ_POST_NOTIFICATIONS
                );
            } catch (Exception ignored) {
                // Ignore if activity cannot display permission prompt
            }
            JSObject ret = new JSObject();
            ret.put("requested", true);
            ret.put("granted", false);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void showSystemNotification(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) {
            call.resolve();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                JSObject ret = new JSObject();
                ret.put("shown", false);
                ret.put("reason", "permission_denied");
                call.resolve(ret);
                return;
            }
        }

        ensureNotificationChannels();

        String title = call.getString("title", "Angel Live");
        String body = call.getString("body", "");
        String channelType = call.getString("channel", "default");
        int notifId = call.getInt("id", (int) (System.currentTimeMillis() & 0x7fffffff));
        String channelId = "chat".equals(channelType) ? CHANNEL_CHAT_ID : CHANNEL_DEFAULT_ID;

        try {
            Intent launchIntent = new Intent(ctx, MainActivity.class);
            launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pendingIntent = PendingIntent.getActivity(ctx, notifId, launchIntent, pendingFlags);
            Uri defaultSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);

            NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, channelId)
                    .setSmallIcon(ctx.getApplicationInfo().icon)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                    .setAutoCancel(true)
                    .setSound(defaultSound)
                    .setContentIntent(pendingIntent);

            NotificationManagerCompat.from(ctx).notify(notifId, builder.build());

            JSObject ret = new JSObject();
            ret.put("shown", true);
            call.resolve(ret);
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("shown", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void setAutoPipEnabled(PluginCall call) {
        final boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        final int aspectW = call.getInt("aspectRatioW", 9);
        final int aspectH = call.getInt("aspectRatioH", 16);
        Activity activity = getActivity();
        if (activity instanceof MainActivity) {
            ((MainActivity) activity).setAutoPipEnabled(enabled, aspectW, aspectH);
        }
        JSObject ret = new JSObject();
        ret.put("enabled", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void enterPictureInPicture(PluginCall call) {
        final int aspectW = call.getInt("aspectRatioW", 9);
        final int aspectH = call.getInt("aspectRatioH", 16);
        Activity activity = getActivity();
        if (!(activity instanceof MainActivity) || activity.isFinishing()) {
            JSObject ret = new JSObject();
            ret.put("entered", false);
            call.resolve(ret);
            return;
        }
        activity.runOnUiThread(() -> {
            boolean entered = ((MainActivity) activity).enterAngelPip(aspectW, aspectH);
            JSObject ret = new JSObject();
            ret.put("entered", entered);
            call.resolve(ret);
        });
    }
}
