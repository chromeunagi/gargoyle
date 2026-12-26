#!/usr/bin/env bash
set -euo pipefail

# Provision the Home Assistant OS (HAOS) ARM64 VirtualBox VM on Apple Silicon.
# Usage:
#   ./scripts/create-haos-vm.sh /path/to/haos_generic-aarch64-17.0.vmdk [vm_name] [bridge_adapter]
#
# Defaults match daemons/com.homeassistant.vm.plist:
#   vm_name        = oraclelinux
#   bridge_adapter = en0: Ethernet

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <path-to-haos-aarch64.vmdk> [vm_name] [bridge_adapter]" >&2
  exit 1
fi

VMDK_SRC="$1"
VM_NAME="${2:-oraclelinux}"
BRIDGE_ADAPTER="${3:-en0: Ethernet}"
VM_DIR="${HOME}/VirtualBox VMs/${VM_NAME}"
VMDK_BASENAME="$(basename "${VMDK_SRC}")"
VMDK_DEST="${VM_DIR}/${VMDK_BASENAME}"

if ! command -v VBoxManage >/dev/null 2>&1; then
  echo "Error: VBoxManage not found. Install VirtualBox 7.2+ for Apple Silicon first." >&2
  exit 1
fi

if [[ ! -f "${VMDK_SRC}" ]]; then
  echo "Error: VMDK not found at ${VMDK_SRC}" >&2
  exit 1
fi

if VBoxManage list vms | grep -q "\"${VM_NAME}\""; then
  echo "Error: VirtualBox VM \"${VM_NAME}\" already exists." >&2
  exit 1
fi

echo "Creating VirtualBox ARM64 VM: ${VM_NAME}"
VBoxManage createvm --name "${VM_NAME}" --ostype "Oracle_arm64" --register

mkdir -p "${VM_DIR}"
if [[ "$(cd "$(dirname "${VMDK_SRC}")" && pwd)/${VMDK_BASENAME}" != "${VMDK_DEST}" ]]; then
  echo "Moving ${VMDK_SRC} -> ${VMDK_DEST}"
  mv "${VMDK_SRC}" "${VMDK_DEST}"
fi

VBoxManage modifyvm "${VM_NAME}" \
  --memory 2048 \
  --cpus 2 \
  --firmware efi \
  --chipset armv8virtual \
  --graphicscontroller qemuramfb \
  --vram 128 \
  --rtcuseutc on \
  --nic1 bridged \
  --bridgeadapter1 "${BRIDGE_ADAPTER}" \
  --nictype1 82540EM

VBoxManage storagectl "${VM_NAME}" \
  --name "VirtioSCSI" \
  --add virtio \
  --controller VirtIO \
  --portcount 3 \
  --bootable on

VBoxManage storageattach "${VM_NAME}" \
  --storagectl "VirtioSCSI" \
  --port 0 \
  --device 0 \
  --type hdd \
  --medium "${VMDK_DEST}"

echo ""
echo "VM \"${VM_NAME}\" created successfully."
echo "Start it headlessly with:"
echo "  VBoxManage startvm \"${VM_NAME}\" --type headless"
echo "Then wait ~60s and open: http://homeassistant.local:8123"
