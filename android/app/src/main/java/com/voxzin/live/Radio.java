package com.voxzin.live;

import android.content.ComponentName;
import androidx.core.content.ContextCompat;
import androidx.media3.common.*;
import androidx.media3.session.*;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.util.concurrent.ListenableFuture;

@CapacitorPlugin(name="Radio")
public class Radio extends Plugin {
    private ListenableFuture<MediaController> future;
    private MediaController player;

    private void report(String message) {
        JSObject data = new JSObject();
        data.put("message", message);
        notifyListeners("state", data);
    }

    @PluginMethod public void play(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://")) { call.reject("HTTPS requerido"); return; }
        getActivity().runOnUiThread(() -> {
            if (future == null) {
                SessionToken token = new SessionToken(getContext(), new ComponentName(getContext(), AudioService.class));
                future = new MediaController.Builder(getContext(), token).buildAsync();
            }
            ListenableFuture<MediaController> pending = future;
            pending.addListener(() -> {
                try {
                    if (pending != future) { call.reject("Cancelado"); return; }
                    if (player == null) {
                        player = pending.get();
                        player.addListener(new Player.Listener() {
                            @Override public void onIsPlayingChanged(boolean playing) {
                                report(playing ? "Audio activo" : "Audio en pausa o cargando");
                            }
                            @Override public void onPlayerError(PlaybackException error) {
                                report("Audio interrumpido · reintentando");
                            }
                        });
                    }
                    player.setMediaItem(new MediaItem.Builder().setUri(url)
                        .setMediaMetadata(new MediaMetadata.Builder().setTitle("Voxzin LIVE").build()).build());
                    player.setVolume(call.getFloat("value", 0.8f));
                    player.prepare();
                    player.play();
                    call.resolve();
                } catch (Exception e) { future = null; call.reject("Error de audio", e); }
            }, ContextCompat.getMainExecutor(getContext()));
        });
    }

    @PluginMethod public void volume(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (player != null) player.setVolume(call.getFloat("value", 0.8f));
            call.resolve();
        });
    }

    @PluginMethod public void stop(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (player != null) { player.stop(); player.clearMediaItems(); }
            if (future != null) MediaController.releaseFuture(future);
            future = null;
            player = null;
            call.resolve();
        });
    }
}
