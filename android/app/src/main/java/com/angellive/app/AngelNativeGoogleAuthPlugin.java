package com.angellive.app;

import android.app.Activity;
import android.os.CancellationSignal;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException;
import androidx.credentials.exceptions.NoCredentialException;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException;

@CapacitorPlugin(name = "AngelNativeGoogleAuth")
public class AngelNativeGoogleAuthPlugin extends Plugin {

    @PluginMethod
    public void signIn(PluginCall call) {
        String serverClientId = call.getString("serverClientId");
        if (serverClientId == null || serverClientId.trim().isEmpty()) {
            call.reject("Missing Google Web Client ID configuration.", "CONFIG_ERROR");
            return;
        }

        Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Android activity is not ready for Google Sign-In.", "ACTIVITY_UNAVAILABLE");
            return;
        }

        final String cleanClientId = serverClientId.trim();

        activity.runOnUiThread(() -> {
            try {
                CredentialManager credentialManager = CredentialManager.create(activity);

                GetSignInWithGoogleOption signInWithGoogleOption =
                        new GetSignInWithGoogleOption.Builder(cleanClientId).build();

                GetCredentialRequest request = new GetCredentialRequest.Builder()
                        .addCredentialOption(signInWithGoogleOption)
                        .build();

                CancellationSignal cancellationSignal = new CancellationSignal();

                credentialManager.getCredentialAsync(
                        activity,
                        request,
                        cancellationSignal,
                        ContextCompat.getMainExecutor(activity),
                        new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                            @Override
                            public void onResult(GetCredentialResponse result) {
                                handleCredentialSuccess(call, result);
                            }

                            @Override
                            public void onError(@NonNull GetCredentialException e) {
                                handleCredentialError(call, e);
                            }
                        }
                );
            } catch (Exception e) {
                String msg = e.getMessage() != null ? e.getMessage() : "Could not launch Google Sign-In.";
                call.reject(msg, "NATIVE_ERROR");
            }
        });
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }

        try {
            CredentialManager credentialManager = CredentialManager.create(activity);
            ClearCredentialStateRequest clearRequest = new ClearCredentialStateRequest();
            credentialManager.clearCredentialStateAsync(
                    clearRequest,
                    new CancellationSignal(),
                    ContextCompat.getMainExecutor(activity),
                    new CredentialManagerCallback<Void, ClearCredentialException>() {
                        @Override
                        public void onResult(Void result) {
                            call.resolve();
                        }

                        @Override
                        public void onError(@NonNull ClearCredentialException e) {
                            call.resolve();
                        }
                    }
            );
        } catch (Exception e) {
            call.resolve();
        }
    }

    private void handleCredentialSuccess(PluginCall call, GetCredentialResponse result) {
        try {
            Credential credential = result.getCredential();
            if (credential instanceof CustomCredential
                    && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                GoogleIdTokenCredential googleCred =
                        GoogleIdTokenCredential.createFrom(credential.getData());
                String idToken = googleCred.getIdToken();
                if (idToken == null || idToken.trim().isEmpty()) {
                    call.reject("Google did not return an ID token.", "EMPTY_TOKEN");
                    return;
                }
                JSObject ret = new JSObject();
                ret.put("idToken", idToken);
                ret.put("email", googleCred.getId());
                if (googleCred.getDisplayName() != null) {
                    ret.put("displayName", googleCred.getDisplayName());
                }
                if (googleCred.getProfilePictureUri() != null) {
                    ret.put("photoUrl", googleCred.getProfilePictureUri().toString());
                }
                call.resolve(ret);
                return;
            }
            call.reject("Unexpected credential type returned by Google Sign-In.", "UNEXPECTED_CREDENTIAL");
        } catch (Exception e) {
            if (e instanceof GoogleIdTokenParsingException) {
                call.reject("Failed to read Google Sign-In token. Please try again.", "TOKEN_PARSE_ERROR");
                return;
            }
            String msg = e.getMessage() != null ? e.getMessage() : "Google Sign-In failed.";
            call.reject(msg, "NATIVE_ERROR");
        }
    }

    private void handleCredentialError(PluginCall call, GetCredentialException e) {
        String rawMsg = e.getMessage() != null ? e.getMessage() : "";
        String lower = rawMsg.toLowerCase();

        if (e instanceof GetCredentialCancellationException || lower.contains("cancel")) {
            call.reject("Google sign-in was cancelled.", "CANCELLED");
            return;
        }
        if (e instanceof NoCredentialException) {
            call.reject(
                    "No Google account found on this device. Add a Google account in Android Settings or sign in with Email.",
                    "NO_CREDENTIAL"
            );
            return;
        }
        if (e instanceof GetCredentialProviderConfigurationException) {
            call.reject(
                    "Google Play Services Credential Manager is unavailable or outdated on this device. Update Google Play Services or sign in with Email.",
                    "PROVIDER_UNAVAILABLE"
            );
            return;
        }
        if (lower.contains("28444")
                || lower.contains("developer_error")
                || lower.contains("10:")
                || lower.contains("sha-1")
                || lower.contains("caller is not authorized")
                || lower.contains("cannot find a matching credential")) {
            call.reject(
                    "Google Sign-In setup incomplete for this APK signature. Add your Android release SHA-1 & SHA-256 fingerprints to com.angellive.app in Firebase Console.",
                    "CONFIG_ERROR"
            );
            return;
        }

        call.reject(
                rawMsg.isEmpty() ? "Google Sign-In failed on this device. Please try again." : rawMsg,
                "NATIVE_ERROR"
        );
    }
}
