# Lee cómo está un equipo. No cambia nada: solo pregunta.
export LC_ALL=C PATH="$PATH:/usr/sbin:/sbin"
part() { printf '\n==%s\n' "$1"; }
part system; uname -s; uname -r; uname -m; hostname
part version; cat /etc/os-release 2>/dev/null || { sw_vers -productName; sw_vers -productVersion; } 2>/dev/null
part cpu; nproc 2>/dev/null || sysctl -n hw.ncpu; grep -m1 'model name' /proc/cpuinfo 2>/dev/null || lscpu 2>/dev/null | grep -m1 'Model name' || sysctl -n machdep.cpu.brand_string 2>/dev/null
part load; cat /proc/loadavg 2>/dev/null || sysctl -n vm.loadavg
part memory; grep -E '^Mem(Total|Available)' /proc/meminfo 2>/dev/null || { sysctl -n hw.memsize; vm_stat; }
part disks; df -Pk 2>/dev/null
part up; cat /proc/uptime 2>/dev/null || { sysctl -n kern.boottime; date +%s; }
part heat; cat /sys/class/thermal/thermal_zone*/temp 2>/dev/null
part route; ip -o route show default 2>/dev/null || route -n get default 2>/dev/null
part links; for i in /sys/class/net/*; do echo "${i##*/} $(cat "$i/address" 2>/dev/null) $(cat "$i/speed" 2>/dev/null)"; done 2>/dev/null
part addresses; ip -o addr 2>/dev/null || ifconfig
part radio; for i in /sys/class/net/*/wireless; do i=${i%/wireless}; iw dev "${i##*/}" link 2>/dev/null; done
part ports; ss -Hltnp 2>/dev/null || netstat -an -p tcp 2>/dev/null | grep LISTEN
part updates; if command -v apt-get >/dev/null 2>&1; then apt-get -s -q upgrade 2>/dev/null | grep -c '^Inst'; elif command -v dnf >/dev/null 2>&1; then dnf -q -C check-update 2>/dev/null | grep -cE '^[^ ]+\.[^ ]+ +[^ ]+ +[^ ]+'; fi
part end
