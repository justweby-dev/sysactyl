/* Test transport for runtimes without a distributable workload. */
#include <arpa/inet.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
int main(void) {
    struct pollfd polls[16];
    int kinds[16], n = 0;
    int port = atoi(getenv("PORT"));
    for (char *p=strtok(getenv("SX_TRANSPORTS"),","); p; p=strtok(NULL,","),port++) {
        for (int udp=0;udp<=1;udp++) {
            if (strcmp(p,"both") && strcmp(p,udp?"udp":"tcp")) continue;
            if (n>=16) return 1;
            int fd=socket(AF_INET,udp?SOCK_DGRAM:SOCK_STREAM,0);
            struct sockaddr_in addr={.sin_family=AF_INET,.sin_port=htons(port)};
            if (fd<0 || bind(fd,(struct sockaddr *)&addr,sizeof addr) || (!udp&&listen(fd,5))) {
                perror("bind");
                return 1;
            }
            kinds[n]=udp;
            polls[n++]=(struct pollfd){.fd=fd,.events=POLLIN};
        }
    }
    if (!n) return 1;
    while (poll(polls,n,90000)>0) for (int i=0;i<n;i++) {
        if (!(polls[i].revents & POLLIN)) continue;
        int fd=polls[i].fd;
        if (kinds[i]) {
            struct sockaddr_in peer;
            socklen_t len=sizeof peer;
            char buf[32];
            if (recvfrom(fd,buf,sizeof buf,0,(struct sockaddr *)&peer,&len)>0)
                sendto(fd,"sx-test",7,0,(struct sockaddr *)&peer,len);
        } else {
            int client=accept(fd,NULL,NULL);
            if (client>=0) {
                send(client,"sx-test",7,MSG_NOSIGNAL);
                close(client);
            }
        }
    }
    return 0;
}
