import { ArgumentTypeName } from "npm:@pcd/pcd-types";
import { POD } from "npm:@pcd/pod";
import { PODPCD, PODPCDPackage } from "npm:@pcd/pod-pcd";
import { SemaphoreIdentityPCDPackage } from "npm:@pcd/semaphore-identity-pcd";
import * as z from "npm:@pcd/zupass-client";
import JSONBig from "npm:json-bigint";
import _ from "npm:lodash";
import serverConfig from "./serverConfig.json" with { type: "json" };

// Dark mode switch
const darkModeSwitchElement = document.getElementById("darkModeSwitch");
const darkModeSwitch = () => {
  const isDarkMode = document.body.classList.toggle("dark-mode");
  darkModeSwitchElement.innerHTML =  isDarkMode ? "🌙" : "☀️";
};
darkModeSwitchElement.onclick = darkModeSwitch;
if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
  darkModeSwitch();
}

const urlParams = new URLSearchParams(window.location.search);

const DEFAULT_PODFOLDER = "Dropped PODs";
document.getElementById("podFolder").value = urlParams.get("podFolder") ?? DEFAULT_PODFOLDER;
const podId = urlParams.get('podId');
const signingServer = urlParams.get("signingServer") ?? serverConfig.signingServer;
const zupassServer = urlParams.get("zupassServer") ?? serverConfig.zupassServer;

let zApi;

try {
  if(!podId)
    throw("No POD ID specified!");
  
  // Fetch POD content from signing server.
  const podContentResponse = await fetch(new URL(`/api/getPODContent/${podId}`, signingServer), {
    method: "GET",
  });
  
  const podContent = await (async () => {try {
    return await podContentResponse.json();
  } catch {
    throw new ReferenceError("Invalid server response.");
  }
                                         
                                        })();
  
  if(typeof podContent !== "object")
    throw new ReferenceError("Invalid POD content ID.");

  // Preview requested POD card.
  const previewContent =
    "<table>" +
    (podContent.zupass_image_url ? `<tr><th><img src=${podContent.zupass_image_url.value}></th></tr>` : "")
    + (podContent.zupass_title ? `<tr><td>${podContent.zupass_title.value}</td></tr>` : "")
    + (podContent.zupass_description ? `<tr><td><i><small>${podContent.zupass_description.value}</small></i></td></tr>` : "" )
    + "</table>";
  
  document.getElementById("podPreview").innerHTML = previewContent;
  
} catch (e) {
  document.getElementById("podPreview").innerHTML = String(e);
}

// POD claiming
const form = document.querySelector("#claimPOD");
form.addEventListener("submit", async (event) => {
  try {
    event.preventDefault();
    document.getElementById("claimPODButton").disabled = true;
    document.getElementById("claimPODButton").value = "⌛ Claiming";

    // It is not currently possible to get a non-sensitive identity
    // proof from Zupass, so create a timestamped POD with identity
    // commitment in owner field and generate a GPC proof.
    // When we have Semaphore V4 support, could replace this with
    // a POD issued by the private key given by the secret scalar.
    const timestamp = String(BigInt(Date.now()));
    const podEntries = {
      owner: { type: "cryptographic", value: await zApi.identity.getIdentityCommitment() },
      dummy0: {type: "int", value: 0n},
      dummy1: {type: "int", value: 1n}
    };
    const privateKey = "AAECAwQFBgcICQABAgMEBQYHCAkAAQIDBAUGBwgJAAE";
    const podPCD = new PODPCD("pod-drop-claim", POD.sign(podEntries, privateKey));
    const proofConfig = JSON.stringify(
      {
        pods: {
          pod0: {
            entries: {
              owner: { isRevealed: true, isOwnerID: true },
              dummy0: {isRevealed: false},
              dummy1: {isRevealed: false}
            }
          }
        },
      });
    
    const proveArgs = {
      proofConfig: {
        argumentType: ArgumentTypeName.String,
        value: proofConfig
      },
      pods: {
        value: {
          pod0: {
            value: await PODPCDPackage.serialize(podPCD),
            argumentType: ArgumentTypeName.PCD,
            pcdType: PODPCDPackage.name,
            userProvided: false
          }
        },
        argumentType: ArgumentTypeName.RecordContainer,
        validatorParams: {
          notFoundMessage: "N/A",
          proofConfig
        },
        userProvided: false
      },
      identity: {
        argumentType: ArgumentTypeName.PCD,
        pcdType: SemaphoreIdentityPCDPackage.name,
        value: undefined,
        userProvided: true
      },
      externalNullifier: {
        argumentType: ArgumentTypeName.String,
        value: timestamp,
        userProvided: false
      },
      membershipLists: {
        argumentType: ArgumentTypeName.String,
      },
      watermark: {
        argumentType: ArgumentTypeName.String
      }
    };
    
    const gpcPCD = await zApi.gpc.prove(proveArgs);
    
    // TODO: Replace this, e.g. fetch a credential instead, handle emails gracefully, ...
    //  const attestedEmails = await zApi.identity.getAttestedEmails();
    const response = await fetch(new URL("/api/sign", signingServer), {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contentID: podId,
        //      emailPCD: attestedEmails[0]
        gpcPCD
      }),
    });
    
    // Check response.ok
    if(!response.ok) {
      throw new Error(`Invalid response: ${await response.text()}`);
    }

    const serialisedPODPCD = await response.json();

    const folder = (new FormData(form)).get("podFolder");

    await zApi.fs.put(folder === "" ? DEFAULT_PODFOLDER : folder, serialisedPODPCD);

    document.getElementById("claimPODButton").value = "🎉 POD claimed!";
  } catch (e) {
    document.getElementById("claimPODButton").value = "👎 Error claiming POD";
    document.getElementById("claimPODButton").disabled = false;
    throw e;
  }
});


// Wallet connection
const zapp = {
  name: "pod-drop",
  permissions: ["read", "write"]
};

const connectForm= document.querySelector("#connectWallet");
connectForm.addEventListener("submit", async (event) => {
  try {
    event.preventDefault();
    document.getElementById("connectWalletStatus").disabled = true;
    document.getElementById("connectWalletStatus").value = "⌛ Connecting";
    zApi = await z.connect(zapp, document.getElementById("iframeContainer"), zupassServer);
    document.getElementById("connectWalletStatus").disabled = false;
    document.getElementById("connectWalletStatus").value = "🚀 Connected";
    document.getElementById("claimPODButton").disabled = false;
  } catch (e) {
    document.getElementById("connectWalletStatus").value = "❌ Connect";
  }

});

