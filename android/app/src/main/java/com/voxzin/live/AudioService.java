package com.voxzin.live;

import android.os.Handler;
import android.os.Looper;
import androidx.media3.common.*;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.*;

public class AudioService extends MediaSessionService {
    private MediaSession session;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override public void onCreate() {
        super.onCreate();
        ExoPlayer player = new ExoPlayer.Builder(this).build();
        player.setWakeMode(C.WAKE_MODE_NETWORK);
        player.setAudioAttributes(new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_SPEECH).build(), false);
        player.setHandleAudioBecomingNoisy(true);
        player.addListener(new Player.Listener() {
            @Override public void onPlayerError(PlaybackException error) {
                handler.postDelayed(() -> {
                    if (player.getPlayWhenReady() && player.getMediaItemCount() > 0) {
                        player.seekToDefaultPosition();
                        player.prepare();
                    }
                }, 3500);
            }
        });
        session = new MediaSession.Builder(this, player).build();
    }

    @Override public MediaSession onGetSession(MediaSession.ControllerInfo info) {
        return info.getUid() == getApplicationInfo().uid || info.isTrusted() ? session : null;
    }

    @Override public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        session.getPlayer().release();
        session.release();
        super.onDestroy();
    }
}
